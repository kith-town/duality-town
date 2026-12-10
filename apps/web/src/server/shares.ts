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
 *   - `GET /api/sheets/<id>` → the same, by the character's own id: the sheet's
 *     address (`/build/c/<id>/`) is its link, so anyone who opens it reads it.
 *
 * A character its player made private (`private: true` in its body) is read
 * by nobody else, by either route.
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

export const SHEETS_PATH = '/api/sheets'
const ID = /^[a-z0-9-]{4,40}$/

/** The slice of a saved body the public routes and the page's preview read. */
export type PublicCharacter = {
  id: string
  name?: string
  levels?: unknown[]
  class?: string | null
  subclass?: string | null
  ancestry?: string | null
  community?: string | null
  portrait?: { kind: string; key?: string } | null
  private?: boolean
  play?: { notes?: string }
}

/** A saved body as others may read it, or null when its player made it private. */
function forOthers(body: string): PublicCharacter | null {
  const character = JSON.parse(body) as PublicCharacter
  if (character.private === true) return null
  // The notes box is the player's own scratchpad: it stays theirs.
  if (character.play) character.play = { ...character.play, notes: '' }
  return character
}

/** The character a share link shows, or null: not a link, stopped, deleted or private. */
export async function sharedCharacter(sql: Sql, token: string): Promise<PublicCharacter | null> {
  if (!TOKEN.test(token)) return null
  const row = await sql.first<{ body: string }>(
    `select c.body from character_shares s
       join characters c on c.account_id = s.account_id and c.id = s.character_id
     where s.token = ? and c.deleted_at is null`,
    token,
  )
  return row ? forOthers(row.body) : null
}

/**
 * The character a sheet's address names, or null: never saved to an account, deleted or private.
 * Ids are per account, so two accounts can hold the same one (a file imported twice): the one
 * saved last is read.
 */
export async function publicCharacter(sql: Sql, id: string): Promise<PublicCharacter | null> {
  if (!ID.test(id)) return null
  const row = await sql.first<{ body: string }>(
    `select body from characters where id = ? and deleted_at is null
     order by updated_at desc limit 1`,
    id,
  )
  return row ? forOthers(row.body) : null
}

/** The answer for `/api/shared/<token>` or `/api/sheets/<id>`, or `null` for any other path. */
export async function handleShared(request: Request, sql: Sql): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  const by = path.startsWith(`${SHARED_PATH}/`)
    ? sharedCharacter
    : path.startsWith(`${SHEETS_PATH}/`)
      ? publicCharacter
      : null
  if (!by) return null
  if (request.method !== 'GET') return json({ errorMessage: 'Read only' }, 405)
  const character = await by(sql, path.slice(path.indexOf('/', 5) + 1))
  if (!character)
    return json({ errorMessage: 'This sheet is private, or not saved to an account' }, 404)
  return json(character)
}
