/**
 * An account's saved characters, in D1 (`migrations/0002_characters.sql`).
 *
 *   - `GET /api/characters` → `{ characters, deleted }`: every saved body, and
 *     the ids deleted on some device, so this one drops its copy.
 *   - `PUT /api/characters/<id>` → saves the body, unless the saved one is
 *     newer (`updatedAt`): the answer is the one kept, so the last edit wins
 *     and a stale device learns it lost. A save that names the copy it was edited
 *     from (`savedOn`) lands only on that copy, or is answered 412 with the newer one.
 *   - `DELETE /api/characters/<id>` → gone, for every device.
 *   - `/api/characters/<id>/share` → its read-only link (`shares.ts`).
 *
 * A save that lets go of an uploaded picture, and a delete, also delete the
 * picture's file when nothing else holds it (`portraits.ts`).
 *
 * The builder keeps working signed out, from the browser's own copy
 * (`src/builder/store.ts`); these routes answer 401 then.
 */

import { isForAnother } from '../lib/auth/paths'
import { savedOn } from '../lib/savedOn'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'
import { showsAnew } from './kithCharacter'
import { dropPortraits, type PortraitStore, portraitKeys } from './portraits'
import { saveOn } from './saveOn'
import { dropShare, handleShare } from './shares'

export const CHARACTERS_PATH = '/api/characters'
/** A sheet is a few kilobytes; this is room for long notes, not for a file. */
export const MAX_BODY_BYTES = 64 * 1024
export const MAX_CHARACTERS = 200

const ID = /^[a-z0-9-]{4,40}$/

type Saved = { id: string; version: number; updatedAt: number }

type Row = { id: string; body: string; updated_at: number; deleted_at: number | null }

export type CharactersAnswer = { characters: unknown[]; deleted: string[] }

/** The answer for an `/api/characters*` request, or `null` for a path that is not one. */
export async function handleCharacters(
  request: Request,
  sql: Sql,
  who: (request: Request) => Promise<Identity | null>,
  now = Date.now(),
  portraits?: PortraitStore,
  /** A character deleted, or saved with another name or privacy: its campaigns' Kith.town pages hear after the answer. */
  changed?: (accountId: string, id: string) => void
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== CHARACTERS_PATH && !path.startsWith(`${CHARACTERS_PATH}/`)) return null
  const id = path.slice(CHARACTERS_PATH.length + 1)
  const method = request.method
  if (method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
  if (isForAnother(request, me.accountId))
    return json({ errorMessage: 'Another account is signed in' }, 409)

  if (id === '') return method === 'GET' ? list(sql, me.accountId) : null
  const share = id.endsWith('/share') ? id.slice(0, -'/share'.length) : null
  if (share !== null)
    return ID.test(share)
      ? handleShare(request, sql, me, share, now)
      : json({ errorMessage: 'No such character' }, 404)
  if (!ID.test(id)) return json({ errorMessage: 'No such character' }, 404)
  if (method === 'PUT') return save(request, sql, me.accountId, id, portraits, changed)
  if (method === 'DELETE') {
    const before = await sql.first<{ body: string }>(
      'select body from characters where account_id = ? and id = ?',
      me.accountId,
      id
    )
    await sql.run(
      `insert into characters (account_id, id, body, updated_at, deleted_at) values (?, ?, '', ?, ?)
       on conflict (account_id, id) do update set body = '', updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at`,
      me.accountId,
      id,
      now,
      now
    )
    await dropPortraits(sql, portraits, me.accountId, portraitKeys(before?.body))
    await dropShare(sql, me.accountId, id)
    changed?.(me.accountId, id)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  return null
}

async function list(sql: Sql, accountId: string): Promise<Response> {
  const rows = await sql.all<Row>(
    'select id, body, updated_at, deleted_at from characters where account_id = ? order by updated_at desc',
    accountId
  )
  const answer: CharactersAnswer = { characters: [], deleted: [] }
  for (const row of rows) {
    if (row.deleted_at !== null) answer.deleted.push(row.id)
    else answer.characters.push(JSON.parse(row.body))
  }
  return json(answer)
}

async function save(
  request: Request,
  sql: Sql,
  accountId: string,
  id: string,
  portraits: PortraitStore | undefined,
  changed?: (accountId: string, id: string) => void
): Promise<Response> {
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    return json({ errorMessage: 'That character is too large to save' }, 413)
  let body: Saved
  try {
    body = JSON.parse(text) as Saved
  } catch {
    return json({ errorMessage: 'Not a character' }, 400)
  }
  if (
    body === null ||
    typeof body !== 'object' ||
    body.id !== id ||
    body.version !== 1 ||
    typeof body.updatedAt !== 'number'
  )
    return json({ errorMessage: 'Not a character' }, 400)

  const existing = await sql.first<Row>(
    'select id, body, updated_at, deleted_at from characters where account_id = ? and id = ?',
    accountId,
    id
  )
  // Deleted on another device: it stays deleted, and this device is told so.
  if (existing?.deleted_at != null) return json({ errorMessage: 'Deleted' }, 410)
  const on = savedOn(request)
  if (existing && on !== null) {
    const saved = await saveOn(sql, 'characters', { accountId, id, on }, body)
    if ('answer' in saved) return saved.answer
    await dropGone(sql, portraits, accountId, existing.body, text)
    if (showsAnew(existing.body, text)) changed?.(accountId, id)
    return json(saved.kept)
  }
  // The saved one is newer: it is kept, and answered, so the caller takes it.
  if (existing && existing.updated_at > body.updatedAt) return json(JSON.parse(existing.body))
  if (!existing) {
    const count = await sql.first<{ n: number }>(
      'select count(*) as n from characters where account_id = ? and deleted_at is null',
      accountId
    )
    if ((count?.n ?? 0) >= MAX_CHARACTERS)
      return json({ errorMessage: `An account holds ${MAX_CHARACTERS} characters at most` }, 409)
  }
  await sql.run(
    `insert into characters (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)
     on conflict (account_id, id) do update set body = excluded.body, updated_at = excluded.updated_at`,
    accountId,
    id,
    text,
    body.updatedAt
  )
  await dropGone(sql, portraits, accountId, existing?.body, text)
  if (showsAnew(existing?.body, text)) changed?.(accountId, id)
  return json(body)
}

/** The artwork a save no longer names goes. */
async function dropGone(
  sql: Sql,
  portraits: PortraitStore | undefined,
  accountId: string,
  before: string | undefined,
  after: string
): Promise<void> {
  const kept = portraitKeys(after)
  const gone = portraitKeys(before).filter(key => !kept.includes(key))
  await dropPortraits(sql, portraits, accountId, gone)
}
