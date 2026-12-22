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
 *     anyone with the link and no session. Its private notes are left out, and the words of its homebrew and bonuses.
 *   - `GET /api/sheets/<id>` → the same, by the character's own id: the sheet's
 *     address (`/build/c/<id>/`) is its link, so anyone who opens it reads it.
 *
 * A character its player made private (`private: true` in its body) is read
 * by nobody else, by either route.
 *
 * A shared sheet is the account's saved copy, so it follows the owner's edits
 * a moment after they make them; nothing is copied when the link is made.
 */

import { createShares, isShareToken, type Shares } from 'kithtown/worker/backup'
import { numbersOnly } from '../builder/gearText'
import type { HandBonus } from '../builder/handBonus'
import type { Homebrew } from '../builder/homebrew'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'

export const SHARED_PATH = '/api/shared'

/** The site's share links, in the kit's shape under Duality Town's table and column names. */
function sharesOf(sql: Sql, now = Date.now()): Shares {
  return createShares(sql, { table: 'character_shares', itemColumn: 'character_id' }, () => now)
}

/** `/api/characters/<id>/share`, for the signed-in owner. `id` is already checked. */
export function handleShare(
  request: Request,
  sql: Sql,
  me: Identity,
  id: string,
  now = Date.now()
): Promise<Response | null> {
  return sharesOf(sql, now).handle(request, me, id, async () => {
    const saved = await sql.first<{ id: string }>(
      'select id from characters where account_id = ? and id = ? and deleted_at is null',
      me.accountId,
      id
    )
    return saved !== null
  })
}

/** Forget a deleted character's link, so it does not come back if the id is reused. */
export function dropShare(sql: Sql, accountId: string, id: string): Promise<void> {
  return sharesOf(sql).stop(accountId, id)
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
  play?: { notes?: string; bonuses?: HandBonus[] }
  homebrew?: Partial<Homebrew>
}

/** A saved body as others may read it, or null when its player made it private. */
function forOthers(body: string): PublicCharacter | null {
  const character = JSON.parse(body) as PublicCharacter
  if (character.private === true) return null
  // The notes box is the player's own scratchpad: it stays theirs.
  if (character.play) character.play = { ...character.play, notes: '' }
  // Its bonuses count, by number: what the player wrote for them is theirs, as homebrew's words are.
  if (character.play?.bonuses)
    character.play.bonuses = character.play.bonuses.map(b => ({ ...b, why: '' }))
  if (character.homebrew) {
    const { weapons = [], armor = [] } = character.homebrew
    character.homebrew = {
      weapons: weapons.map(w => numbersOnly(w, 'Homebrew weapon')),
      armor: armor.map(a => numbersOnly(a, 'Homebrew armor'))
    }
  }
  return character
}

/** The character a share link shows, or null: not a link, stopped, deleted or private. */
export async function sharedCharacter(sql: Sql, token: string): Promise<PublicCharacter | null> {
  if (!isShareToken(token)) return null
  const row = await sql.first<{ body: string }>(
    `select c.body from character_shares s
       join characters c on c.account_id = s.account_id and c.id = s.character_id
     where s.token = ? and c.deleted_at is null`,
    token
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
    id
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
