/**
 * Campaigns that come and go with Kith.town (docs/adr/006-kith-managed-tables.md).
 * Deleting a Kith.town account hides the campaigns only that person runs, there
 * and here, until they sign in to Kith.town again (`KithSite.shown`); and a
 * campaign deleted here is told to Kith.town, which drops its own if it never
 * met or asks its GM about it (`tellKithGone`).
 */

import type { KithBinding } from 'kithtown/client'
import { shownOf, siteGateway } from 'kithtown/kith/worker'
import type { Identity } from './auth/index'
import type { Sql } from './db'
import { kithKnows } from './kith'
import { tableFor } from './kithTable'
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

/** How long before the one retry. */
const RETRY_MS = 3_000

/**
 * Its GM deleted a campaign here that was on Kith.town: Kith.town hears it, once
 * it is gone here, unless another table here is still linked to it. Asked twice,
 * after the answer; a miss leaves Kith.town's campaign, which its GM can conclude there.
 */
export async function tellKithGone(
  kith: KithBinding | undefined,
  sql: Sql,
  me: Identity,
  kithCampaignId: string | null,
  wait: number = RETRY_MS
): Promise<void> {
  if (kith === undefined || kithCampaignId === null) return
  try {
    if ((await tableFor(sql, kithCampaignId)) !== null) return
    if (!(await kithKnows(sql, me.discordId))) return
    const client = siteGateway(kith, me.discordId)
    try {
      await client.siteCampaignGone(kithCampaignId)
    } catch {
      await new Promise(resolve => setTimeout(resolve, wait))
      await client.siteCampaignGone(kithCampaignId)
    }
  } catch (error) {
    console.warn('[kith] could not say a campaign was deleted', kithCampaignId, error)
  }
}
