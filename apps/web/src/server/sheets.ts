/**
 * Characters read by anyone, with no session: `GET /api/sheets/<id>`. A sheet's address
 * (`/build/c/<id>/`) is its link. It is the account's saved copy, so it follows the owner's edits
 * a moment after they make them. Its private notes are left out, and the words of its homebrew
 * and bonuses. A character its player made private (`private: true` in its body) is read by
 * nobody else.
 */

import { numbersOnly } from '../builder/gearText'
import type { HandBonus } from '../builder/handBonus'
import type { Homebrew } from '../builder/homebrew'
import { json } from './auth/index'
import type { Sql } from './db'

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

/** The answer for `/api/sheets/<id>`, or `null` for any other path. */
export async function handleSheets(request: Request, sql: Sql): Promise<Response | null> {
  const path = new URL(request.url).pathname.replace(/(.)\/$/, '$1')
  if (!path.startsWith(`${SHEETS_PATH}/`)) return null
  if (request.method !== 'GET') return json({ errorMessage: 'Read only' }, 405)
  const character = await publicCharacter(sql, path.slice(SHEETS_PATH.length + 1))
  if (!character)
    return json({ errorMessage: 'This sheet is private, or not saved to an account' }, 404)
  return json(character)
}
