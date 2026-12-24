/** A player's seat here: its row in the shared database, and their place in the table's room. */

import type { Sql } from './db'
import type { TableRooms } from './tables'

/** Account `a` as Kith names them, in SQL: their Discord id, or without one their Kith account. */
export const PERSON = `coalesce(a.discord_id, case when a.central_id like 'kith:%'
  then 'account:' || substr(a.central_id, 6) end)`

type Seat = { tableId: string; accountId: string }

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

/** Note that somebody came off the table here alone, first, so nothing of Kith's seats them again. */
export async function noteOff(sql: Sql, { tableId, accountId }: Seat, now: number): Promise<void> {
  await sql.run(
    `insert into seat_removals (table_id, account_id, removed_at)
     select ?, account_id, ? from accounts where account_id = ?
     on conflict (table_id, account_id) do update set removed_at = excluded.removed_at`,
    tableId,
    now,
    accountId
  )
}

/** Take a player's seat away here: never one taken since `now`, following the invite again. */
export async function leaveSeat(
  sql: Sql,
  rooms: TableRooms,
  seat: Seat,
  now: number
): Promise<void> {
  const { tableId, accountId } = seat
  await sql.run(
    'delete from table_seats where table_id = ? and account_id = ? and joined_at <= ?',
    tableId,
    accountId,
    now
  )
  const still = await sql.first(
    'select 1 from table_seats where table_id = ? and account_id = ?',
    tableId,
    accountId
  )
  if (still === null) await leaveRoom(sql, rooms, seat)
}
