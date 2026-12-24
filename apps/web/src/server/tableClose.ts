/** Closing a live table: its seats, its room and what this site keeps of it. */

import type { Identity } from './auth/index'
import type { Sql } from './db'
import { askKith, DELETE, notChanged } from './kithChange'
import type { KithDeps } from './kithLink'
import type { TableRooms } from './tables'

export async function closeTable(sql: Sql, rooms: TableRooms, id: string): Promise<void> {
  await sql.run('delete from table_seats where table_id = ?', id)
  await sql.run('delete from seat_removals where table_id = ?', id)
  await sql.run('delete from kith_seat_asks where table_id = ?', id)
  await sql.run('delete from kith_copies where table_id = ?', id)
  // Its row goes last: a room that did not close is found again by the next try.
  await rooms(id).close()
  await sql.run('delete from live_tables where id = ?', id)
}

/**
 * A deleted campaign closes its table, so nobody is left at one with no GM: once Kith.town
 * has let go of one it keeps, or why it can't be deleted now.
 */
export async function closeCampaignTable(
  deps: KithDeps,
  me: Identity,
  campaignId: string
): Promise<Response | null> {
  const row = await deps.sql.first<{ id: string }>(
    'select id from live_tables where owner_id = ? and campaign_id = ?',
    me.accountId,
    campaignId
  )
  if (row === null) return null
  const asked = await askKith(deps, me, row.id, DELETE)
  if (typeof asked !== 'string') return notChanged(asked)
  await closeTable(deps.sql, deps.rooms, row.id)
  return null
}
