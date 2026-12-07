/**
 * Read-only links to a character's sheet, kept in D1
 * (`migrations/0006_character_shares.sql`).
 *
 *   - `GET /api/characters/<id>/share` → `{ token }`, or `{ token: null }`
 *     when the character is not shared.
 *   - `POST /api/characters/<id>/share` → `{ token }`: the character's link,
 *     made the first time. The character must already be saved in the account.
 *   - `DELETE /api/characters/<id>/share` → the link stops working.
 *   - `GET /api/shared/<token>` → the character as it is saved now, for
 *     anyone with the link and no session. Its private notes are left out.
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
  const existing = await sql.first<{ token: string }>(
    'select token from character_shares where account_id = ? and character_id = ?',
    me.accountId,
    id,
  )
  if (request.method === 'GET') return json({ token: existing?.token ?? null })
  if (request.method === 'DELETE') {
    await sql.run(
      'delete from character_shares where account_id = ? and character_id = ?',
      me.accountId,
      id,
    )
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  if (request.method !== 'POST') return null
  if (existing) return json({ token: existing.token })
  const saved = await sql.first<{ id: string }>(
    'select id from characters where account_id = ? and id = ? and deleted_at is null',
    me.accountId,
    id,
  )
  if (!saved) return json({ errorMessage: 'Save this character to your account first' }, 409)
  const token = newToken()
  await sql.run(
    'insert into character_shares (token, account_id, character_id, created_at) values (?, ?, ?, ?)',
    token,
    me.accountId,
    id,
    now,
  )
  return json({ token })
}

/** Forget a deleted character's link, so it does not come back if the id is reused. */
export async function dropShare(sql: Sql, accountId: string, id: string): Promise<void> {
  await sql.run(
    'delete from character_shares where account_id = ? and character_id = ?',
    accountId,
    id,
  )
}

/** The answer for `/api/shared/<token>`, or `null` for a path that is not one. */
export async function handleShared(request: Request, sql: Sql): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (!path.startsWith(`${SHARED_PATH}/`)) return null
  if (request.method !== 'GET') return json({ errorMessage: 'Read only' }, 405)
  const token = path.slice(SHARED_PATH.length + 1)
  const gone = json({ errorMessage: 'This link no longer shows a character' }, 404)
  if (!TOKEN.test(token)) return gone
  const row = await sql.first<{ body: string }>(
    `select c.body from character_shares s
       join characters c on c.account_id = s.account_id and c.id = s.character_id
     where s.token = ? and c.deleted_at is null`,
    token,
  )
  if (!row) return gone
  const character = JSON.parse(row.body) as { play?: { notes?: string } }
  // The notes box is the player's own scratchpad: it stays theirs.
  if (character.play) character.play = { ...character.play, notes: '' }
  return json(character)
}
