/** A player's seat here: its row in the shared database, and their place in the table's room. */

import type { Sql } from './db'
import type { TableRooms } from './tables'

type Seat = { tableId: string; accountId: string }

/** Whoever has a seat here is in the table's room. */
async function seatInRoom(
  sql: Sql,
  rooms: TableRooms,
  { tableId, accountId }: Seat
): Promise<void> {
  const seat = await sql.first<{ name: string | null }>(
    `select a.name from table_seats s join accounts a on a.account_id = s.account_id
     where s.table_id = ? and s.account_id = ?`,
    tableId,
    accountId
  )
  if (seat === null) return
  await rooms(tableId).seat({ accountId, name: (seat.name ?? '').trim() || 'Someone' })
}

/**
 * Take a player's seat away here: never one taken since `now`, following the invite again. Out of
 * the room first, so one whose room did not answer still has their row, and it is tried again.
 */
export async function leaveSeat(
  sql: Sql,
  rooms: TableRooms,
  seat: Seat,
  now: number
): Promise<void> {
  const { tableId, accountId } = seat
  const newer = await sql.first(
    'select 1 from table_seats where table_id = ? and account_id = ? and joined_at > ?',
    tableId,
    accountId,
    now
  )
  if (newer !== null) return
  await rooms(tableId).unseat(accountId)
  try {
    await sql.run(
      'delete from table_seats where table_id = ? and account_id = ? and joined_at <= ?',
      tableId,
      accountId,
      now
    )
  } finally {
    // Taken again meanwhile; or still theirs, where that failed.
    await seatInRoom(sql, rooms, seat)
  }
}
