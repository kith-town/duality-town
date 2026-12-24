/**
 * Campaigns that come and go with Kith.town (docs/adr/006-kith-managed-tables.md).
 * Deleting a Kith.town account hides the campaigns only that person runs, there
 * and here, until they sign in to Kith.town again: a copy says so (`./kithCopy.ts`),
 * or `KithSite.shown` for one that has none yet.
 */

import { shownOf } from 'kithtown/kith/worker'
import type { Sql } from './db'
import type { TableRooms } from './tables'

/** SQL: the live table `t` (its alias) is not hidden with its Kith.town campaign. */
export const notAway = (t: string): string =>
  `not exists (select 1 from kith_away h where h.kith_campaign_id = ${t}.kith_campaign_id)`

/** Whether a Kith.town campaign is hidden just now. */
export async function isAway(sql: Sql, kithCampaignId: string | null): Promise<boolean> {
  if (kithCampaignId === null) return false
  return (
    (await sql.first(
      'select 1 as away from kith_away where kith_campaign_id = ?',
      kithCampaignId
    )) !== null
  )
}

/**
 * Kith's word on a campaign: hidden, with everybody at its tables here sent
 * away, or shown again as it was. Characters are their players' own throughout.
 * Kith asks until this answers, so a room that can't be reached is asked again.
 */
export async function shown(
  sql: Sql,
  rooms: TableRooms,
  raw: unknown,
  now: number = Date.now()
): Promise<{ ok: true }> {
  const input = shownOf(raw)
  if (input === null) throw new Error('not a Kith campaign')
  if (input.shown) {
    await sql.run('delete from kith_away where kith_campaign_id = ?', input.kithCampaignId)
    return { ok: true }
  }
  await sql.run(
    'insert into kith_away (kith_campaign_id, away_at) values (?, ?) on conflict do nothing',
    input.kithCampaignId,
    now
  )
  const tables = await sql.all<{ id: string }>(
    'select id from live_tables where kith_campaign_id = ?',
    input.kithCampaignId
  )
  await Promise.all(tables.map(t => rooms(t.id).sendAway()))
  return { ok: true }
}
