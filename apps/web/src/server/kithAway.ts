/**
 * Campaigns that come and go with Kith.town (docs/adr/006-kith-managed-tables.md).
 * Deleting a Kith.town account hides the campaigns only that person runs, there
 * and here, until they sign in to Kith.town again: a copy says so (`./kithCopy.ts`).
 */

import type { Sql } from './db'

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
