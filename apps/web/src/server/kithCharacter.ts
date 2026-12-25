/**
 * The character a player plays at a table, as Kith.town shows it
 * (docs/adr/006-kith-managed-tables.md): its name, and its sheet's address
 * unless they made it private. Kith.town asks (`./kithPlayed.ts`).
 */

import { SITE_ORIGIN } from '../lib/site'
import type { Sql } from './db'

/** A seated character as far as Kith.town hears of it. */
export type Played = { id: string; name: string; private: boolean }

/** The same, of a character as the room keeps it. */
export function playedOf(character: string): Played | null {
  const c = JSON.parse(character) as Record<string, unknown>
  if (typeof c.id !== 'string') return null
  return {
    id: c.id,
    name: typeof c.name === 'string' ? c.name.trim() : '',
    private: c.private === true
  }
}

/**
 * What Kith.town shows of a character: as its player last saved it, which a
 * table they haven't opened since doesn't know. One not saved to their account
 * has no page yet; one deleted, or with no name, isn't shown.
 */
export async function shownOf(
  sql: Sql,
  accountId: string,
  played: Played
): Promise<{ name: string; sheetUrl: string | null } | null> {
  const saved = await sql.first<{ body: string; deleted_at: number | null }>(
    'select body, deleted_at from characters where account_id = ? and id = ?',
    accountId,
    played.id
  )
  if (saved?.deleted_at != null) return null
  const { name, private: hidden } = (saved && playedOf(saved.body)) ?? played
  if (name === '') return null
  const sheetUrl = saved && !hidden ? new URL(`/build/c/${played.id}/`, SITE_ORIGIN).href : null
  return { name, sheetUrl }
}
