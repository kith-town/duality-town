/**
 * What an account saves as whole JSON bodies in D1, its characters (`characters.ts`) and its
 * campaigns (`campaigns.ts`), under `/api/<table>`: the kit's routes (`handleSavedList`), the same
 * on every game site, behind this site's sign-in, and `PUT /api/<table>/<id>` for a page loaded
 * before them.
 *
 * The apps keep working signed out, from the browser's own copy (`src/lib/listStore.ts`); these
 * routes answer 401 then.
 */

import { type D1List, handleSavedList, type SavedBody } from 'kithtown/saving/d1'
import { isForAnother } from '../lib/auth/paths'
import { type Identity, json, sameOrigin } from './auth/index'
import type { SavedSql } from './db'

const ID = /^[a-z0-9-]{4,40}$/

type Row = { body: string; updated_at: number; deleted_at: number | null }

/** One kind of saved item, and what its own table does around the kit's steps. */
export type SavedKind = D1List<Identity> & {
  readonly table: 'characters' | 'campaigns'
  /** An address of its own in place of an id, or undefined. */
  readonly other?: (id: string, me: Identity) => Promise<Response | null> | undefined
}

/** A body either route stores. */
export const isSaved = (body: Record<string, unknown>): boolean => body.version === 1

/**
 * A refusal the page takes as the last word. Of a 4xx it reads some as its own business: 409 says
 * another account is signed in, and a 403 or 404 is tried again.
 */
export const forGood = (refusal: Response | null): Response | null =>
  refusal && refusal.status >= 400 && refusal.status < 500
    ? new Response(refusal.body, { status: 422, headers: refusal.headers })
    : refusal

/** The answer for an `/api/<table>*` request, or `null` for a path that is not one. */
export async function handleSaved(
  request: Request,
  sql: SavedSql,
  who: (request: Request) => Promise<Identity | null>,
  now: number,
  kind: SavedKind
): Promise<Response | null> {
  const url = new URL(request.url)
  const base = `/api/${kind.table}`
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== base && !path.startsWith(`${base}/`)) return null
  const [id = '', log] = path.slice(base.length + 1).split('/')
  if (request.method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
  // As a page before the kit's routes names it; the kit reads its own.
  if (isForAnother(request, me.accountId))
    return json({ errorMessage: 'Another account is signed in' }, 409)
  const other = id === '' ? undefined : kind.other?.(id, me)
  if (other) return other
  if (id !== '' && !ID.test(id)) return json({ errorMessage: `No such ${kind.one}` }, 404)
  if (id !== '' && log === undefined && request.method === 'PUT')
    return saveWhole(request, sql, kind, me, id)
  return (
    (await handleSavedList(request, sql.d1, me, kind, now)) ??
    json({ errorMessage: `No such ${kind.one}` }, 404)
  )
}

/*
 * ---- A page loaded before edits saves the whole item. Kept while such tabs may be open, and for
 * a rollback: what it writes is a row like any other, which the kit's pages merge with. ----
 */

/**
 * What a save was edited from: the `updatedAt` the account's copy had when the page last read it.
 * It lands only while the account still has that copy, and is answered 412 with the newer one
 * otherwise. Older pages still send none, and the newest `updatedAt` wins.
 */
export const SAVED_ON = 'x-duality-saved-on'

function savedOn(request: Request): number | null {
  const n = Number(request.headers.get(SAVED_ON) ?? Number.NaN)
  return Number.isSafeInteger(n) ? n : null
}

async function saveWhole(
  request: Request,
  sql: SavedSql,
  kind: SavedKind,
  me: Identity,
  id: string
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
    !isSaved(sent) ||
    typeof sent.updatedAt !== 'number'
  )
    return json({ errorMessage: `Not a ${one}` }, 400)
  const body = (await kind.keep?.(me, sent)) ?? sent

  const row = () =>
    sql.first<Row>(
      `select body, updated_at, deleted_at from ${table} where account_id = ? and id = ?`,
      accountId,
      id
    )
  const existing = await row()
  // Deleted on another device: it stays deleted, and this device is told so.
  const gone = () => json({ errorMessage: 'Deleted' }, 410)
  if (existing?.deleted_at != null) return gone()
  const on = savedOn(request)
  if (existing && on !== null) {
    const kept = { ...body, updatedAt: Math.max(body.updatedAt, on + 1) }
    // One statement checks and writes: two devices often save in the same moment.
    const landed = await sql.first<{ id: string }>(
      `update ${table} set body = ?, updated_at = ?
       where account_id = ? and id = ? and deleted_at is null and updated_at = ? returning id`,
      JSON.stringify(kept),
      kept.updatedAt,
      accountId,
      id,
      on
    )
    if (!landed) {
      const now = await row()
      if (!now || now.deleted_at !== null) return gone()
      return json(JSON.parse(now.body), 412)
    }
    await kind.saved?.(me, existing.body, JSON.stringify(kept))
    return json(kept)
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
    JSON.stringify(body),
    body.updatedAt
  )
  // Deleted, or saved newer, on another device meanwhile: that stands.
  const saved = await row()
  if (!saved || saved.deleted_at !== null) return gone()
  await kind.saved?.(me, existing?.body, saved.body)
  return json(JSON.parse(saved.body))
}
