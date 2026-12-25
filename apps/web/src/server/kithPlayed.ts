/**
 * `KithSite.characters`: who plays which character at a table linked to Kith.town, read as
 * Kith.town shows it (Jrvs, Dec 25 2026: "rather than a sync, a live read"). Who sits with which
 * character is the room's to say; its name and sheet are as its player last saved it.
 */

import { charactersOf, type PlayedCharacter } from 'kithtown/kith/worker'
import type { Sql } from './db'
import { type Played, shownOf } from './kithCharacter'
import { PERSON } from './kithSeats'
import { nameable } from './kithTable'
import { bringPending, type TableRooms, wake } from './tables'

/** Throws when it can't say: an empty answer would tell Kith.town that nobody has a character. */
export async function characters(
  sql: Sql,
  rooms: TableRooms,
  input: unknown
): Promise<{ characters: PlayedCharacter[] }> {
  const asked = charactersOf(input)
  if (asked === null) throw new Error('ill-formed')
  const table = await sql.first<{ id: string }>(
    `select id from live_tables where kith_campaign_id = ? and campaign_id = ?
     order by created_at limit 1`,
    asked.kithCampaignId,
    asked.siteCampaignId
  )
  if (table === null) throw new Error('no such campaign here')
  await wake(sql, table.id, rooms)
  await bringPending(sql, table.id, rooms)
  const seats = await sql.all<{ account_id: string; person: string | null }>(
    `select s.account_id, ${PERSON} as person from table_seats s
       join accounts a on a.account_id = s.account_id where s.table_id = ?
       order by s.joined_at, s.account_id`,
    table.id
  )
  const played = (await rooms(table.id).played(seats.map(s => s.account_id))) as
    | (Played | null)[]
    | null
  if (played === null) throw new Error('its room is not open')
  const found = await Promise.all(
    seats.map(async ({ account_id, person }, n) => {
      const character = played[n]
      if (!character || !nameable(person)) return []
      const shown = await shownOf(sql, account_id, character)
      return shown === null ? [] : [{ person, ...shown }]
    })
  )
  return { characters: found.flat() }
}
