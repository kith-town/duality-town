/**
 * Linking a campaign here to Kith.town's (docs/adr/006-kith-managed-tables.md). Kith is told
 * what this site has of it, its address and players, seats whoever it lacks, once, and
 * answers the first copy (`./kithCopy.ts`). Asked from here when a GM starts, names or opens
 * one (`linkUp`), and by Kith for one started there or linked before copies (`link`).
 */

import { type KithBinding, KithError, type SiteCampaignBody } from 'kithtown/client'
import { askKithChange, linkAskOf, siteGateway } from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import type { Sql } from './db'
import { heldCopy, takeCopy } from './kithCopy'
import { PERSON } from './kithSeats'
import { adopt, campaignUrl, ProvisionRefusal, provision } from './kithSite'
import { kithKnows, nameable } from './kithTable'
import { MAX_SEATS, type TableRooms } from './tables'

type Side = NonNullable<SiteCampaignBody['site']>

/** What this site has of table `id`: its GM's page, how many it seats and the players Kith can name. */
export async function sideOf(sql: Sql, id: string, campaignId: string): Promise<Side> {
  const players = await sql.all<{ person: string | null; name: string | null }>(
    `select ${PERSON} as person, a.name from table_seats s
       join accounts a on a.account_id = s.account_id where s.table_id = ? order by s.joined_at`,
    id
  )
  return {
    url: campaignUrl(campaignId),
    takes: MAX_SEATS,
    players: players.flatMap(({ person, name }) =>
      nameable(person) ? [{ person, ...(name?.trim() ? { name: name.trim() } : {}) }] : []
    )
  }
}

/**
 * `KithSite.link`: link the campaign named, or the one linked already, or make one for this
 * GM, and say what is here. Refusals are words for the GM, as `adopt`'s and `provision`'s.
 */
export async function link(sql: Sql, rooms: TableRooms, raw: unknown) {
  const ask = linkAskOf(raw)
  if (ask === null) throw new ProvisionRefusal('Not a Kith.town campaign')
  const { siteCampaignId, kithCampaignId, gm, names } = ask
  const [discordId = '', ...aliases] = names
  const made =
    siteCampaignId === undefined
      ? await provision(sql, rooms, {
          ...gm,
          discordId,
          aliases,
          kithCampaignId,
          campaignName: ask.name
        })
      : await adopt(sql, { discordId, aliases, campaignId: siteCampaignId, kithCampaignId })
  const table = await sql.first<{ name: string }>(
    'select name from live_tables where id = ?',
    made.tableId
  )
  return {
    siteCampaignId: made.campaignId,
    name: table?.name ?? ask.name,
    ...(await sideOf(sql, made.tableId, made.campaignId))
  }
}

export type KithDeps = { sql: Sql; rooms: TableRooms; kith: KithBinding | undefined }

/** How long a new campaign's link waits before its one retry. */
const RETRY_MS = 3_000
/** Kith's answers that are worth that retry although under 500: too slow, too many. */
const BUSY = new Set([408, 429])

type Linking = {
  owner_id: string
  campaign_id: string
  name: string
  kith_campaign_id: string | null
  kith_asked_id: string | null
  person: string | null
  pick: string | null
  off: number
}

/**
 * Link table `id` as its GM, unless Kith's copy of it is here already. `linked`, it has its
 * copy; `alone`, it is this site's own for now (no name yet, a GM Kith doesn't have, or Kith
 * won't link it); `away`, Kith could not say. A GM who has never signed in to Kith.town is
 * asked for once (`kith_asked_id`): Kith links it itself when they do. `pick` is the Kith
 * campaign its GM picked for it (`./kithStart.ts`). Never throws.
 */
export async function linkUp(
  { sql, rooms, kith }: KithDeps,
  id: string,
  { pick, retry = RETRY_MS }: { pick?: string; retry?: number | null } = {}
): Promise<'linked' | 'alone' | 'away'> {
  if (kith === undefined) return 'away'
  let failed: unknown
  try {
    // A pick Kith no longer links (it ended, say) is let go, and Kith makes one, as for any other.
    let picks = true
    for (const pause of retry === null ? [0] : [0, retry]) {
      if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause))
      // Read again each time: the GM may have renamed, deleted or linked it since.
      let row = await linking(sql, id)
      while (row !== null) {
        const name = row.name.trim()
        if (row.off || name === '') return 'alone'
        if ((await heldCopy(sql, id)) !== null) return 'linked'
        if (row.kith_campaign_id === null && row.kith_asked_id !== null && pick === undefined)
          return 'alone'
        if (row.person === null || !(await kithKnows(sql, row.person))) return 'alone'
        const picked = row.kith_campaign_id ?? pick ?? (picks ? row.pick : null)
        try {
          const { campaignId, copy } = await siteGateway(kith, row.person).siteCampaign({
            siteCampaignId: row.campaign_id,
            name,
            ...(picked === null ? {} : { campaignId: picked }),
            site: await sideOf(sql, id, row.campaign_id)
          })
          if (copy === undefined) {
            const kept = await sql.first(
              'update live_tables set kith_asked_id = ? where id = ? returning id',
              campaignId,
              id
            )
            if (kept === null) await tellGone(kith, row.person, campaignId)
            return 'alone'
          }
          // Renamed here while Kith was answering, before there was anything to rename there.
          const typed = (await linking(sql, id))?.name.trim() ?? name
          // Deleted here while Kith was answering.
          if ('gone' in (await takeCopy(sql, rooms, copy))) {
            const undone = await askKithChange(kith, row.person, copy.link, { change: 'delete' })
            if (!undone.ok) console.warn('[kith] a deleted campaign stays there', undone.why)
            return 'alone'
          }
          if (picked === null && typed !== name && typed !== '') {
            const change = { change: 'rename', name: typed } as const
            const renamed = await askKithChange(kith, row.person, copy.link, change)
            if (renamed.ok && renamed.copy) await takeCopy(sql, rooms, renamed.copy)
          }
          return 'linked'
        } catch (error) {
          failed = error
          if (!(error instanceof KithError) || error.status >= 500 || BUSY.has(error.status)) break
          // Refused: asking the same again changes nothing.
          if (picked === null || pick !== undefined || row.kith_campaign_id !== null) return 'alone'
          picks = false
          await sql.run(
            'delete from kith_picks where account_id = ? and campaign_id = ?',
            row.owner_id,
            row.campaign_id
          )
          row = await linking(sql, id)
        }
      }
      if (row === null) return 'alone'
    }
  } catch (error) {
    failed = error
  }
  if (retry !== null) reportError(failed, { where: 'kith.link', table: id })
  return 'away'
}

/** Its campaign here is deleted, and was never linked: Kith's own goes too. Never throws. */
export async function tellGone(
  kith: KithBinding | undefined,
  person: string,
  campaignId: string
): Promise<void> {
  if (kith === undefined) return
  await siteGateway(kith, person)
    .siteCampaignGone(campaignId)
    .catch(error => console.warn('[kith] was not told of a deleted campaign', campaignId, error))
}

const linking = (sql: Sql, id: string) =>
  sql.first<Linking>(
    `select t.owner_id, t.campaign_id, t.name, t.kith_campaign_id, t.kith_asked_id,
       ${PERSON} as person,
       (select p.kith_campaign_id from kith_picks p
         where p.account_id = t.owner_id and p.campaign_id = t.campaign_id) as pick,
       exists (select 1 from kith_off o
         where o.account_id = t.owner_id and o.campaign_id = t.campaign_id) as off
     from live_tables t join accounts a on a.account_id = t.owner_id where t.id = ?`,
    id
  )

/** Just named here: its GM may still be typing, and the address Kith makes keeps the name. */
export const NAMING_MS = 10_000

/** {@link linkUp}, once a first name has been left alone a while. */
export async function linkNamed(deps: KithDeps, id: string, wait: number): Promise<void> {
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
  await linkUp(deps, id)
}
