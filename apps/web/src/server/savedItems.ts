/**
 * What an account saves as whole JSON bodies in D1, its characters
 * (`characters.ts`) and its campaigns (`campaigns.ts`), under `/api/<table>`:
 *
 *   - `GET /api/<table>` → `{ <table>, deleted }`: every saved body, and
 *     the ids deleted on some device, so this one drops its copy.
 *   - `PUT /api/<table>/<id>` → saves the body, unless the saved one is
 *     newer (`updatedAt`): the answer is the one kept, so the last edit wins
 *     and a stale device learns it lost. A save that names the copy it was edited
 *     from (`savedOn`) lands only on that copy, or is answered 412 with the newer one.
 *   - `DELETE /api/<table>/<id>` → gone, for every device.
 *
 * The apps keep working signed out, from the browser's own copy
 * (`src/lib/listStore.ts`); these routes answer 401 then.
 */

import { isForAnother } from '../lib/auth/paths'
import { savedOn } from '../lib/savedOn'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'
import { saveOn } from './saveOn'

const ID = /^[a-z0-9-]{4,40}$/

export type SavedBody = {
  id: string
  name?: unknown
  version: number
  updatedAt: number
  createdAt?: unknown
}

type Row = { id: string; body: string; updated_at: number; deleted_at: number | null }

/** One kind of saved item, and what its own table does around the shared steps. */
export type SavedKind = {
  table: 'characters' | 'campaigns'
  /** One of them, in words: "character". */
  one: string
  maxBytes: number
  /** The most an account holds. */
  most: number
  /** An address of its own in place of an id, or undefined. */
  other?: (id: string, me: Identity) => Promise<Response | null> | undefined
  /** Round a save: `save` does it, with `change` made to the body first. */
  saving?: (
    me: Identity,
    id: string,
    save: (change?: (body: SavedBody) => SavedBody) => Promise<Response>
  ) => Promise<Response>
  /** Why one not saved before can't be, or null. */
  refuseNew?: (me: Identity, body: SavedBody) => Promise<Response | null>
  /** A save landed: the body it replaced, if any, and the one kept. */
  saved?: (me: Identity, before: string | undefined, after: string) => Promise<void>
  /** Before it is marked gone, which a device takes as done and never sends again: why it can't be, or null. */
  deleting?: (me: Identity, id: string) => Promise<Response | null>
  /** It is gone: the body it had, if any. */
  deleted?: (me: Identity, before: string | undefined) => Promise<void>
}

/** The answer for an `/api/<table>*` request, or `null` for a path that is not one. */
export async function handleSaved(
  request: Request,
  sql: Sql,
  who: (request: Request) => Promise<Identity | null>,
  now: number,
  kind: SavedKind
): Promise<Response | null> {
  const url = new URL(request.url)
  const base = `/api/${kind.table}`
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== base && !path.startsWith(`${base}/`)) return null
  const id = path.slice(base.length + 1)
  const method = request.method
  if (method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
  if (isForAnother(request, me.accountId))
    return json({ errorMessage: 'Another account is signed in' }, 409)

  if (id === '') return method === 'GET' ? list(sql, kind, me.accountId) : null
  const other = kind.other?.(id, me)
  if (other) return other
  if (!ID.test(id)) return json({ errorMessage: `No such ${kind.one}` }, 404)
  if (method === 'PUT') {
    const put = (change?: (body: SavedBody) => SavedBody) =>
      save(request, sql, kind, me, id, change)
    return kind.saving ? kind.saving(me, id, put) : put()
  }
  if (method === 'DELETE') {
    const refusal = await kind.deleting?.(me, id)
    if (refusal) return refusal
    const before = await sql.first<{ body: string }>(
      `select body from ${kind.table} where account_id = ? and id = ?`,
      me.accountId,
      id
    )
    await sql.run(
      `insert into ${kind.table} (account_id, id, body, updated_at, deleted_at) values (?, ?, '', ?, ?)
       on conflict (account_id, id) do update set body = '', updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at`,
      me.accountId,
      id,
      now,
      now
    )
    await kind.deleted?.(me, before?.body)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  return null
}

async function list(sql: Sql, { table }: SavedKind, accountId: string): Promise<Response> {
  const rows = await sql.all<Row>(
    `select id, body, updated_at, deleted_at from ${table} where account_id = ? order by updated_at desc`,
    accountId
  )
  return json({
    [table]: rows.filter(r => r.deleted_at === null).map(r => JSON.parse(r.body)),
    deleted: rows.filter(r => r.deleted_at !== null).map(r => r.id)
  })
}

async function save(
  request: Request,
  sql: Sql,
  kind: SavedKind,
  me: Identity,
  id: string,
  change: (body: SavedBody) => SavedBody = body => body
): Promise<Response> {
  const { table, one, most } = kind
  const { accountId } = me
  const text = await request.text()
  if (new TextEncoder().encode(text).length > kind.maxBytes)
    return json({ errorMessage: `That ${one} is too large to save` }, 413)
  let sent: SavedBody
  try {
    sent = JSON.parse(text) as SavedBody
  } catch {
    return json({ errorMessage: `Not a ${one}` }, 400)
  }
  if (
    sent === null ||
    typeof sent !== 'object' ||
    sent.id !== id ||
    sent.version !== 1 ||
    typeof sent.updatedAt !== 'number'
  )
    return json({ errorMessage: `Not a ${one}` }, 400)
  const body = change(sent)

  const existing = await sql.first<Row>(
    `select id, body, updated_at, deleted_at from ${table} where account_id = ? and id = ?`,
    accountId,
    id
  )
  // Deleted on another device: it stays deleted, and this device is told so.
  if (existing?.deleted_at != null) return json({ errorMessage: 'Deleted' }, 410)
  const on = savedOn(request)
  if (existing && on !== null) {
    const saved = await saveOn(sql, table, { accountId, id, on }, body)
    if ('answer' in saved) return saved.answer
    await kind.saved?.(me, existing.body, JSON.stringify(saved.kept))
    return json(saved.kept)
  }
  // The saved one is newer: it is kept, and answered, so the caller takes it.
  if (existing && existing.updated_at > body.updatedAt) return json(JSON.parse(existing.body))
  if (!existing) {
    const count = await sql.first<{ n: number }>(
      `select count(*) as n from ${table} where account_id = ? and deleted_at is null`,
      accountId
    )
    if ((count?.n ?? 0) >= most)
      return json({ errorMessage: `An account holds ${most} ${table} at most` }, 409)
    const refusal = await kind.refuseNew?.(me, body)
    if (refusal) return refusal
  }
  await sql.run(
    `insert into ${table} (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)
     on conflict (account_id, id) do update set body = excluded.body, updated_at = excluded.updated_at
       where ${table}.deleted_at is null and ${table}.updated_at <= excluded.updated_at`,
    accountId,
    id,
    body === sent ? text : JSON.stringify(body),
    body.updatedAt
  )
  // Deleted, or saved newer, on another device meanwhile: that stands.
  const saved = await sql.first<{ body: string }>(
    `select body from ${table} where account_id = ? and id = ? and deleted_at is null`,
    accountId,
    id
  )
  if (saved === null) return json({ errorMessage: 'Deleted' }, 410)
  await kind.saved?.(me, existing?.body, saved.body)
  return json(JSON.parse(saved.body))
}
