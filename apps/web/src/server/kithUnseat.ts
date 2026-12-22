/**
 * Kith's word that a player came off its table (docs/adr/006-kith-managed-tables.md),
 * heard here as `KithSite.unseat`. The other way round is `./kithSeats.ts`.
 */

import {
  isKithPerson,
  kithNames,
  ProvisionRefusal,
  seatedOf,
  type UnseatInput
} from 'kithtown/kith/worker'
import type { Sql } from './db'
import { seatInRoom } from './kithSeats'
import { accountsHere, marks } from './kithSite'
import { tableFor } from './kithTable'
import type { TableRooms } from './tables'

/**
 * Take a player who left the Kith table, or was taken off it, off the table of
 * `gm` here linked to it, as their own leaving would: no removal is kept, so
 * either site's invite seats them again. A seat taken here since they left
 * there (`leftAt`) stands. Nobody seated, or the table's own GM, is fine already.
 */
export async function unseat(
  sql: Sql,
  rooms: TableRooms,
  raw: UnseatInput
): Promise<Record<string, never>> {
  const names = kithNames(raw)
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const kithCampaignId = seatedOf(raw)?.kithCampaignId
  if (kithCampaignId === undefined || !Number.isFinite(raw.leftAt))
    throw new ProvisionRefusal('Not a Kith table')
  if (!isKithPerson(raw.gm))
    throw new ProvisionRefusal('That campaign’s GM here is not the one Kith checked')
  const table = await tableFor(sql, kithCampaignId, raw.gm)
  if (table === null)
    throw new ProvisionRefusal('No campaign of that GM here is linked to that Kith table')
  const accounts = await accountsHere(sql, names)
  if (accounts.length === 0) return {}
  const seats = await sql.all<{ account_id: string; joined_at: number }>(
    `select account_id, joined_at from table_seats where table_id = ? and joined_at < ?
       and account_id in (${marks(accounts.length)})`,
    table.id,
    // The second they left in is before it: Kith counts in seconds.
    (raw.leftAt + 1) * 1000,
    ...accounts
  )
  for (const { account_id: accountId, joined_at: joinedAt } of seats) {
    // The room first: cut off here, they are seated still, and Kith asks again.
    await rooms(table.id).unseat(accountId)
    await sql.run(
      'delete from table_seats where table_id = ? and account_id = ? and joined_at = ?',
      table.id,
      accountId,
      joinedAt
    )
    // Back by the invite here meanwhile, which stands.
    await seatInRoom(sql, rooms, { tableId: table.id, accountId })
  }
  return {}
}
