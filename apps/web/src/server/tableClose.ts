/** Closing a live table: its seats, its room and what this site keeps of it. */

import type { Identity } from './auth/index'
import { DELETE, notChanged } from './kithChange'
import { type KithDeps, kithOf } from './kithTables'

/** `viewer`: its GM, as Kith.town names them. */
export async function closeTable(deps: KithDeps, id: string, viewer: string): Promise<void> {
  const { sql, rooms } = deps
  await sql.run('delete from table_seats where table_id = ?', id)
  // Its rows go last: a room that did not close is found again by the next try, as it was on Kith.town.
  await rooms(id).close()
  await kithOf(deps).forget(id, viewer)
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
  const asked = await kithOf(deps).change(row.id, { viewer: me.discordId }, DELETE)
  if (typeof asked !== 'string') return notChanged(asked)
  await closeTable(deps, row.id, me.discordId)
  return null
}
