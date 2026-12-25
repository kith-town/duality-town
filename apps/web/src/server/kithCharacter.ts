/**
 * The character a player plays at a table, on their Kith.town seat
 * (docs/adr/006-kith-managed-tables.md): its name, and its sheet's address
 * unless they made it private. The table's room says it as it changes there
 * (`table/durable.ts`), one at a time per player; opening the campaign's page
 * and deleting the character ask the room to say it again. Best effort: the table
 * plays on without Kith, `table_seats.kith_told` keeps whether Kith took it, and
 * the hourly run (`kithUntold.ts`) says again what it didn't. One Kith took late,
 * after its answer was given up on, is put right by the next. So `kith_characters` errs toward saying it once too often, never toward
 * believing a character is off that isn't.
 */

import type { KithBinding } from 'kithtown/client'
import { syncKithSeat } from 'kithtown/kith/worker'
import { SITE_ORIGIN } from '../lib/site'
import type { Sql } from './db'
import { PERSON } from './kithSeats'
import { tableFor } from './kithTable'
import type { TableRooms } from './tables'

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

type Seat = { tableId: string; accountId: string }

/**
 * Says what the seat holds now; whether Kith.town shows it so. Kith keeps one
 * character of this site's per player of a campaign, so somebody with a seat at
 * the table Kith seats its players on (`tableFor`) is shown only as played there.
 */
export async function tellCharacter(
  kith: KithBinding | undefined,
  sql: Sql,
  { tableId, accountId }: Seat,
  played: Played | null
): Promise<boolean> {
  const row = await sql.first<{ campaign: string; person: string | null }>(
    `select t.kith_campaign_id as campaign, ${PERSON} as person
       from table_seats s join live_tables t on t.id = s.table_id
         join accounts a on a.account_id = s.account_id
       where s.table_id = ? and s.account_id = ? and t.kith_campaign_id is not null`,
    tableId,
    accountId
  )
  if (row === null || row.person === null) return false
  const { campaign, person } = row
  // Untold until Kith answers, so one cut off part way is said again.
  const told = (campaignTold: string | null) =>
    sql.run(
      'update table_seats set kith_told = ?, kith_tried_at = ? where table_id = ? and account_id = ?',
      campaignTold,
      Date.now(),
      tableId,
      accountId
    )
  await told(null)
  const taken = await say(kith, sql, { tableId, accountId }, { campaign, person }, played)
  if (taken) await told(campaign)
  return taken
}

/** `tellCharacter`'s word to Kith.town itself; whether it took it. */
async function say(
  kith: KithBinding | undefined,
  sql: Sql,
  { tableId, accountId }: Seat,
  { campaign, person }: { campaign: string; person: string },
  played: Played | null
): Promise<boolean> {
  const kept = (await tableFor(sql, campaign))?.id ?? tableId
  if (kept !== tableId) {
    const seat = await sql.first(
      'select 1 from table_seats where table_id = ? and account_id = ?',
      kept,
      accountId
    )
    if (seat !== null) return false
  }
  const there = await sql.first<{ unsure: number }>(
    'select unsure from kith_characters where kith_campaign_id = ? and account_id = ?',
    campaign,
    accountId
  )
  const mark = (unsure: 0 | 1) =>
    sql.run(
      `insert into kith_characters (kith_campaign_id, account_id, unsure) values (?, ?, ?)
       on conflict (kith_campaign_id, account_id) do update set unsure = excluded.unsure`,
      campaign,
      accountId,
      unsure
    )
  const shown = played && (await shownOf(sql, accountId, played))
  if (shown) {
    // Marked first: Kith may take it and its answer be lost, or it still be on its way there.
    await mark(1)
    const synced = await syncKithSeat(kith, person, campaign, shown)
    if (synced && there?.unsure !== 1) await mark(0)
    return synced
  }
  if (there === null) return true
  if (!(await syncKithSeat(kith, person, campaign, null))) return false
  // One Kith never answered may land after this: the next time says so once more.
  if (there.unsure === 1) await mark(0)
  else
    await sql.run(
      'delete from kith_characters where kith_campaign_id = ? and account_id = ?',
      campaign,
      accountId
    )
  return true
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

/** Whether a save changes what Kith.town shows of a character. */
export function showsAnew(before: string | undefined, after: string): boolean {
  if (before === undefined) return true
  return JSON.stringify(playedOf(before)) !== JSON.stringify(playedOf(after))
}

/**
 * A character saved with a change Kith.town shows (`showsAnew`), or deleted from
 * the account: every table its player plays it at says so.
 */
export async function tellSaved(
  sql: Sql,
  rooms: TableRooms,
  accountId: string,
  characterId: string
): Promise<void> {
  const seats = await sql.all<{ table_id: string }>(
    `select s.table_id from table_seats s join live_tables t on t.id = s.table_id
       where s.account_id = ? and t.kith_campaign_id is not null`,
    accountId
  )
  for (const { table_id } of seats)
    try {
      const room = rooms(table_id)
      if ((await room.characterOf(accountId)) === characterId) await room.tellKith(accountId)
    } catch (error) {
      console.warn(
        '[tables] a saved or deleted character was not told to Kith.town',
        table_id,
        error
      )
    }
}
