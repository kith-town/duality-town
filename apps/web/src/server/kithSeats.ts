/**
 * A player's seat here, said on Kith.town (docs/adr/006-kith-managed-tables.md).
 * Taken by the GM's invite here, they are seated on the campaign there too
 * (`seatOnKith`). Given up, or taken away by the GM, they come off it there and
 * on every other site it is on: the seat here goes at once, and what Kith has
 * not heard yet waits in `seat_leaves`, told after the answer (`tellLeft`) and
 * again by the hourly job (`sweepLeaves`).
 */

import { type KithBinding, KithError } from 'kithtown/client'
import { siteGateway } from 'kithtown/kith/worker'
import type { Identity } from './auth/index'
import type { Sql } from './db'
import type { KithRow } from './kith'
import { keepSeatAnswer, kithKnows, tableFor } from './kithTable'
import type { TableRooms } from './tables'

/** Kith's answers under 500 that are worth asking again: too slow, too many. */
const BUSY = new Set([408, 429])
/** How many the hourly job tells in one go. */
const MAX_TOLD = 25
/** How long an invite followed here counts as one, while Kith.town can't answer it. */
const INVITE_COUNTS_MS = 24 * 60 * 60 * 1000
/** How long Kith's answer to a seat is kept before a page opening asks again. */
const ASKED_AGAIN_MS = 60 * 60 * 1000

/** Account `a` as Kith names them, in SQL: their Discord id, or without one their Kith account. */
export const PERSON = `coalesce(a.discord_id, case when a.central_id like 'kith:%'
  then 'account:' || substr(a.central_id, 6) end)`

type Seat = { tableId: string; accountId: string }

/** Whether Kith heard and answered, though it was a no: asking again changes nothing. */
const answered = (error: unknown): error is KithError =>
  error instanceof KithError && error.status < 500 && !BUSY.has(error.status)

/** Their seat here, with when they followed an invite Kith has not answered yet. */
const seatHere = (sql: Sql, tableId: string, accountId: string) =>
  sql.first<{ invited_at: number | null }>(
    'select invited_at from table_seats where table_id = ? and account_id = ?',
    tableId,
    accountId
  )

/** Whether they followed the GM's invite here and Kith.town has not answered it yet. */
export const invitedHere = async (sql: Sql, tableId: string, accountId: string): Promise<boolean> =>
  typeof (await seatHere(sql, tableId, accountId))?.invited_at === 'number'

/** Seated here, by their own say just now: Kith.town is to hear so afresh. */
async function sayAgain(sql: Sql, { tableId, accountId }: Seat): Promise<void> {
  await sql.run(
    'delete from kith_seat_asks where table_id = ? and account_id = ?',
    tableId,
    accountId
  )
  await sql.run(
    'update table_seats set invited_at = ? where table_id = ? and account_id = ?',
    Date.now(),
    tableId,
    accountId
  )
}

/**
 * A player seated here takes their seat at the linked Kith table too (ADR-006);
 * whether Kith seated them. Best effort: Kith slow, down or refusing never
 * undoes the seat here, and a player with no Discord is not sent. Only from the
 * table Kith reads (`KithSite.seated` answers for it), since Kith checks the
 * seat there before it seats them.
 *
 * One who followed the invite here (`invited_at`) is said to have, until they
 * are on the Kith table, for a day at most. Otherwise only their page opened, and Kith puts back
 * nobody who has left there. Asked at most hourly while Kith's answer is kept
 * (`kith_seat_asks`, with its words for a no; following the invite clears it),
 * so a no for now, a full table or Discord away, is asked again. A 404 is not
 * kept: Kith answers it too when it could not check the seat with this site.
 */
export async function seatOnKith(
  kith: KithBinding | undefined,
  sql: Sql,
  me: Pick<Identity, 'accountId' | 'discordId'>,
  row: KithRow
): Promise<boolean> {
  const kithCampaignId = row.kith_campaign_id
  const asked = Date.now()
  if (!kith || !kithCampaignId) return false
  if (!(await kithKnows(sql, me.discordId).catch(() => false))) return false
  try {
    if ((await tableFor(sql, kithCampaignId))?.id !== row.id) return false
    const seat = await seatHere(sql, row.id, me.accountId)
    if (seat === null) return false
    const { invited_at: invitedAt } = seat
    const kept = await sql.first(
      `select 1 from kith_seat_asks where table_id = ? and account_id = ?
         and kith_campaign_id = ? and answered_at > ?`,
      row.id,
      me.accountId,
      kithCampaignId,
      Date.now() - ASKED_AGAIN_MS
    )
    if (kept !== null) return false
    const invited = invitedAt !== null && invitedAt > Date.now() - INVITE_COUNTS_MS
    /** Kith's answer, unless they followed the invite while it was on its way: that one's counts. */
    const keep = async (refusal: string | null) => {
      const now = await seatHere(sql, row.id, me.accountId)
      if (now?.invited_at !== invitedAt) return
      await keepSeatAnswer(sql, row.id, me.accountId, kithCampaignId, { asked, refusal })
    }
    let failed: unknown
    try {
      await siteGateway(kith, me.discordId).seat(kithCampaignId, { invited })
    } catch (error) {
      // Kith's own no (left, removed, full, ended) stands for a while.
      if (error instanceof KithError && error.status === 409) await keep(error.message)
      if (answered(error)) throw error
      failed = error
    }
    // Off the table here since, and Kith may have heard that before it seated them.
    if ((await seatHere(sql, row.id, me.accountId)) === null) {
      await noteLeft(sql, { tableId: row.id, accountId: me.accountId }, kithCampaignId)
      await tellLeft(kith, sql, { tableId: row.id, accountId: me.accountId })
      return false
    }
    if (failed !== undefined) throw failed
    await keep(null)
    return true
  } catch (error) {
    console.warn('[tables] Kith seat failed', kithCampaignId, error)
    return false
  }
}

/** Note that somebody with no seat here came off the table, for Kith.town to hear. */
function noteLeft(
  sql: Sql,
  { tableId, accountId }: Seat,
  kithCampaignId: string
): Promise<unknown> {
  return sql.run(
    `insert into seat_leaves (table_id, account_id, kith_campaign_id, removed, left_at)
     select t.id, a.account_id, ?1, exists (select 1 from seat_removals r
         where r.table_id = t.id and r.account_id = a.account_id), ?2
       from live_tables t join accounts a on a.account_id = ?4
       where t.id = ?3 and not exists (select 1 from table_seats s
         where s.table_id = t.id and s.account_id = a.account_id)
     on conflict (table_id, account_id) do update set removed = excluded.removed,
       kith_campaign_id = excluded.kith_campaign_id,
       left_at = max(excluded.left_at, seat_leaves.left_at + 1)`,
    kithCampaignId,
    Date.now(),
    tableId,
    accountId
  )
}

/** Whoever has a seat here is in the table's room; whether they have one. */
export async function seatInRoom(
  sql: Sql,
  rooms: TableRooms,
  { tableId, accountId }: Seat
): Promise<boolean> {
  const seat = await sql.first<{ name: string | null }>(
    `select a.name from table_seats s join accounts a on a.account_id = s.account_id
     where s.table_id = ? and s.account_id = ?`,
    tableId,
    accountId
  )
  if (seat === null) return false
  await rooms(tableId).seat({ accountId, name: (seat.name ?? '').trim() || 'Someone' })
  return true
}

/** Take somebody whose seat is gone out of the table's room, unless they took it again meanwhile. */
export async function leaveRoom(sql: Sql, rooms: TableRooms, seat: Seat): Promise<void> {
  await rooms(seat.tableId).unseat(seat.accountId)
  await seatInRoom(sql, rooms, seat)
}

/**
 * Take a player's seat away here, noting it for Kith.town (`tellLeft`) when the
 * campaign there seats its players on this table. Somebody with no seat notes nothing.
 */
export async function leaveSeat(
  sql: Sql,
  rooms: TableRooms,
  seat: Seat,
  kithCampaignId: string | null,
  { removed, now }: { removed: boolean; now: number }
): Promise<void> {
  const { tableId, accountId } = seat
  if (kithCampaignId !== null && (await tableFor(sql, kithCampaignId))?.id === tableId)
    // Before the seat goes, so Kith seating them at this moment can't slip in between.
    await sql.run(
      `insert into seat_leaves (table_id, account_id, kith_campaign_id, removed, left_at)
       select table_id, account_id, ?, ?, ? from table_seats
         where table_id = ? and account_id = ? and joined_at <= ?
       on conflict (table_id, account_id) do update set removed = excluded.removed,
         kith_campaign_id = excluded.kith_campaign_id, left_at = excluded.left_at`,
      kithCampaignId,
      removed ? 1 : 0,
      now,
      tableId,
      accountId,
      now
    )
  // Never a seat taken since: they followed the invite again as this was on its way.
  await sql.run(
    'delete from table_seats where table_id = ? and account_id = ? and joined_at <= ?',
    tableId,
    accountId,
    now
  )
  if ((await seatHere(sql, tableId, accountId)) === null) await leaveRoom(sql, rooms, seat)
}

/**
 * Tell Kith.town that a player came off a campaign here, as them, if it has not
 * heard. Its yes or its no settles it; away or busy, it waits for the next time.
 * Somebody who took a seat again while Kith was hearing it is seated there again.
 * Never throws.
 */
export async function tellLeft(
  kith: KithBinding | undefined,
  sql: Sql,
  { tableId, accountId }: Seat
): Promise<void> {
  if (kith === undefined) return
  try {
    const left = await sql.first<{
      kith_campaign_id: string
      removed: number
      left_at: number
      person: string | null
    }>(
      // Named as Kith names them: their Discord id, or without one their Kith account.
      `select l.kith_campaign_id, l.removed, l.left_at,
         ${PERSON} as person
       from seat_leaves l join accounts a on a.account_id = l.account_id
       where l.table_id = ? and l.account_id = ?`,
      tableId,
      accountId
    )
    if (left === null) return
    const { kith_campaign_id: campaignId, person } = left
    // When they left, in Kith's seconds: a place taken there since stands.
    const leftAt = Math.floor(left.left_at / 1000)
    if (person !== null && (await kithKnows(sql, person)))
      try {
        await siteGateway(kith, person).leave(
          campaignId,
          left.removed ? { removed: true, leftAt } : { leftAt }
        )
      } catch (error) {
        // Deleted here since, Kith can't ask who its GM is: their leaving is all there is to say.
        const gone =
          left.removed === 1 &&
          (await sql.first('select 1 from live_tables where id = ?', tableId)) === null
        if (gone && answered(error))
          await siteGateway(kith, person)
            .leave(campaignId, { leftAt })
            .catch(failed => {
              // Its no settles this too: they weren't on it, or took a place there since.
              if (!answered(failed)) throw failed
            })
        else if (!answered(error)) {
          // Back here meanwhile, and Kith may take them off all the same: their page says so again.
          await sayAgain(sql, { tableId, accountId })
          throw error
        }
      }
    await sql.run(
      'delete from seat_leaves where table_id = ? and account_id = ? and left_at = ?',
      tableId,
      accountId,
      left.left_at
    )
    if (person === null) return
    // Back since, by either site's invite: said again, as Kith may have heard this last.
    await sayAgain(sql, { tableId, accountId })
    const row = await sql.first<KithRow>('select * from live_tables where id = ?', tableId)
    if (row !== null) await seatOnKith(kith, sql, { accountId, discordId: person }, row)
  } catch (error) {
    console.warn('[tables] Kith.town not told of a leaving yet', tableId, error)
  }
}

/** Before an account is deleted: what Kith.town has not heard of its leavings, told now or never. */
export async function tellLeftBefore(
  kith: KithBinding | undefined,
  sql: Sql,
  accountId: string
): Promise<void> {
  const waiting = await sql.all<{ table_id: string }>(
    'select table_id from seat_leaves where account_id = ?',
    accountId
  )
  await Promise.all(waiting.map(w => tellLeft(kith, sql, { tableId: w.table_id, accountId })))
}

/** The hourly job: everything Kith.town has not heard yet, a few at a time and in no order. */
export async function sweepLeaves(sql: Sql, kith: KithBinding | undefined): Promise<number> {
  if (kith === undefined) return 0
  const waiting = await sql.all<{ table_id: string; account_id: string }>(
    'select table_id, account_id from seat_leaves order by random() limit ?',
    MAX_TOLD
  )
  await Promise.all(
    waiting.map(w => tellLeft(kith, sql, { tableId: w.table_id, accountId: w.account_id }))
  )
  return waiting.length
}
