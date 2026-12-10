/**
 * Read-only links to a character's sheet, kept in D1
 * (`migrations/0006_character_shares.sql`).
 *
 *   - `GET /api/characters/<id>/share` → `{ token, private }`, `token` null
 *     when the character has no link yet.
 *   - `POST /api/characters/<id>/share` → `{ token, private }`: the
 *     character's link, made the first time. The character must already be
 *     saved in the account.
 *   - `PATCH /api/characters/<id>/share` with `{ private }` → the same answer:
 *     a private character's link shows nothing to anyone; making it public
 *     again brings the same link back. The link is made first if need be.
 *   - `DELETE /api/characters/<id>/share` → the link stops working for good;
 *     the next one is a new address.
 *   - `GET /api/shared/<token>` → the character as it is saved now, for
 *     anyone with the link and no session, unless it is private. Its notes
 *     are left out.
 *
 * Every saved character can have a link, and a link is public unless the
 * owner makes the character private: the sheet's own "Copy link" makes it.
 *
 * A shared sheet is the account's saved copy, so it follows the owner's edits
 * a moment after they make them; nothing is copied when the link is made.
 */

import { type Identity, json } from './auth/index'
import type { Sql } from './db'

export const SHARED_PATH = '/api/shared'
const TOKEN = /^[A-Za-z0-9_-]{22}$/

/** 16 random bytes, base64url: 22 characters nobody can guess. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** `/api/characters/<id>/share`, for the signed-in owner. `id` is already checked. */
export async function handleShare(
  request: Request,
  sql: Sql,
  me: Identity,
  id: string,
  now = Date.now(),
): Promise<Response | null> {
  const existing = await sql.first<{ token: string; private: number }>(
    'select token, private from character_shares where account_id = ? and character_id = ?',
    me.accountId,
    id,
  )
  const answer = (row: { token: string; private: number } | null) =>
    json({ token: row?.token ?? null, private: Boolean(row?.private) })
  if (request.method === 'GET') return answer(existing)
  if (request.method === 'DELETE') {
    await sql.run(
      'delete from character_shares where account_id = ? and character_id = ?',
      me.accountId,
      id,
    )
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  if (request.method !== 'POST' && request.method !== 'PATCH') return null
  let hide: boolean | null = null
  if (request.method === 'PATCH') {
    const body = (await request.json().catch(() => null)) as { private?: unknown } | null
    if (typeof body?.private !== 'boolean') return json({ errorMessage: 'Say private or not' }, 400)
    hide = body.private
  }
  if (existing) {
    if (hide === null || Boolean(existing.private) === hide) return answer(existing)
    await sql.run(
      'update character_shares set private = ? where account_id = ? and character_id = ?',
      hide ? 1 : 0,
      me.accountId,
      id,
    )
    return answer({ token: existing.token, private: hide ? 1 : 0 })
  }
  const saved = await sql.first<{ id: string }>(
    'select id from characters where account_id = ? and id = ? and deleted_at is null',
    me.accountId,
    id,
  )
  if (!saved) return json({ errorMessage: 'Save this character to your account first' }, 409)
  const token = newToken()
  await sql.run(
    'insert into character_shares (token, account_id, character_id, created_at, private) values (?, ?, ?, ?, ?)',
    token,
    me.accountId,
    id,
    now,
    hide ? 1 : 0,
  )
  return answer({ token, private: hide ? 1 : 0 })
}

/** Forget a deleted character's link, so it does not come back if the id is reused. */
export async function dropShare(sql: Sql, accountId: string, id: string): Promise<void> {
  await sql.run(
    'delete from character_shares where account_id = ? and character_id = ?',
    accountId,
    id,
  )
}

export const isToken = (token: string) => TOKEN.test(token)

/**
 * The character a link shows, as saved now and without its notes, or null when the link shows
 * nothing: not a link, stopped, deleted, or private. Private and gone look the same from outside.
 */
export async function sharedCharacter(sql: Sql, token: string): Promise<SharedCharacter | null> {
  if (!TOKEN.test(token)) return null
  const row = await sql.first<{ body: string }>(
    `select c.body from character_shares s
       join characters c on c.account_id = s.account_id and c.id = s.character_id
     where s.token = ? and s.private = 0 and c.deleted_at is null`,
    token,
  )
  if (!row) return null
  const character = JSON.parse(row.body) as SharedCharacter
  // The notes box is the player's own scratchpad: it stays theirs.
  if (character.play) character.play = { ...character.play, notes: '' }
  return character
}

/** The slice of a saved body this module and the link's page read. */
export type SharedCharacter = {
  id: string
  name?: string
  levels?: unknown[]
  class?: string | null
  subclass?: string | null
  ancestry?: string | null
  community?: string | null
  portrait?: { kind: string; key?: string } | null
  play?: { notes?: string }
}

/** The answer for `/api/shared/<token>`, or `null` for a path that is not one. */
export async function handleShared(request: Request, sql: Sql): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (!path.startsWith(`${SHARED_PATH}/`)) return null
  if (request.method !== 'GET') return json({ errorMessage: 'Read only' }, 405)
  const character = await sharedCharacter(sql, path.slice(SHARED_PATH.length + 1))
  if (!character) return json({ errorMessage: 'This link does not show a character' }, 404)
  return json(character)
}
