/**
 * An account's saved characters (`/api/characters`), in D1
 * (`migrations/0002_characters.sql`), saved and listed as `savedItems.ts` says.
 *
 * A save that lets go of an uploaded picture, and a delete, also delete the
 * picture's file when nothing else holds it (`portraits.ts`). A deleted one also comes off
 * every campaign it plays in; its player keeps their seat (`tables.ts`).
 */

import type { Identity } from './auth/index'
import type { SavedSql } from './db'
import { dropPortraits, type PortraitStore, portraitKeys } from './portraits'
import { handleSaved, isSaved } from './savedItems'
import { dropFromTables, type TableRooms } from './tables'

export const CHARACTERS_PATH = '/api/characters'
/** A sheet is a few kilobytes; this is room for long notes, not for a file. */
export const MAX_BODY_BYTES = 64 * 1024
export const MAX_CHARACTERS = 200

/** The list as the kit keeps it, whoever saves to it. */
export const CHARACTER_LIST = {
  table: 'characters',
  one: 'character',
  maxBytes: MAX_BODY_BYTES,
  most: MAX_CHARACTERS,
  isOne: isSaved
} as const

export type CharactersAnswer = { characters: unknown[]; deleted: string[] }

/** The answer for an `/api/characters*` request, or `null` for a path that is not one. */
export function handleCharacters(
  request: Request,
  sql: SavedSql,
  who: (request: Request) => Promise<Identity | null>,
  now = Date.now(),
  portraits?: PortraitStore,
  rooms?: TableRooms
): Promise<Response | null> {
  /** The artwork `before` named and `after` does not goes. */
  const dropGone = (me: Identity, before: string | undefined, after?: string) => {
    const kept = portraitKeys(after)
    const gone = portraitKeys(before).filter(key => !kept.includes(key))
    return dropPortraits(sql, portraits, me.accountId, gone)
  }
  return handleSaved(request, sql, who, now, {
    ...CHARACTER_LIST,
    saved: dropGone,
    // First: a room that can't be reached fails the delete, and the device sends it again.
    deleting: async (me, id) => {
      if (rooms) await dropFromTables(sql, me.accountId, id, rooms)
      return null
    },
    deleted: dropGone
  })
}
