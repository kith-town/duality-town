/**
 * Linking a campaign here to Kith.town's (docs/adr/006-kith-managed-tables.md). Kith is told
 * what this site has of it, its address and players, seats whoever it lacks, once, and
 * answers the first copy (`./kithCopy.ts`). Asked from here when a GM starts, names or opens
 * one (`linkUp`), and by Kith for one started there or linked before copies (`link`).
 */

import type { KithBinding } from 'kithtown/client'
import { type KeptCampaigns, linkAskOf, linkOnKith, type SiteSide } from 'kithtown/kith/worker'
import type { Sql } from './db'
import { heldCopy, settle, takeCopy, unlink } from './kithCopy'
import { PERSON } from './kithSeats'
import { adopt, campaignUrl, ProvisionRefusal, provision } from './kithSite'
import { nameable } from './kithTable'
import { MAX_SEATS, type TableRooms } from './tables'

/** What this site has of table `id`: its GM's page, how many it seats and the players Kith can name. */
export async function sideOf(sql: Sql, id: string, campaignId: string): Promise<SiteSide> {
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
  const { siteCampaignId, kithCampaignId, names } = ask
  const made =
    siteCampaignId === undefined
      ? await provision(sql, rooms, ask)
      : await adopt(sql, { names, campaignId: siteCampaignId, kithCampaignId })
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

/**
 * How the campaigns here are kept as copies of Kith's, for the steps every game site shares
 * (`linkOnKith`, `changeOnKith` and `checkKithCopies` of `kithtown/kith/worker`). Each is known by
 * its live table's id; Kith knows it by its campaign's (`campaign_id`), as its address does.
 */
export function keptTables({ sql, rooms }: Pick<KithDeps, 'sql' | 'rooms'>): KeptCampaigns {
  return {
    sql,
    async all() {
      // In no order, so a night that can't reach them all misses others the next.
      const tables = await sql.all<{ id: string }>(
        'select id from live_tables where kith_campaign_id is not null order by random()'
      )
      return tables.map(table => table.id)
    },
    async linkOf(id) {
      const row = await sql.first<{ linked: string | null }>(
        'select kith_campaign_id as linked from live_tables where id = ?',
        id
      )
      return row?.linked ?? null
    },
    held: id => heldCopy(sql, id),
    take: copy => takeCopy(sql, rooms, copy),
    settle: id => settle(sql, rooms, id),
    letGo: id => unlink(sql, rooms, id),
    async toLink(id) {
      const row = await sql.first<Linking>(
        `select t.campaign_id, t.name, t.kith_campaign_id, t.kith_asked_id, ${PERSON} as person,
           (select p.kith_campaign_id from kith_picks p
             where p.account_id = t.owner_id and p.campaign_id = t.campaign_id) as pick
         from live_tables t join accounts a on a.account_id = t.owner_id where t.id = ?`,
        id
      )
      const name = row?.name.trim() ?? ''
      if (row === null || name === '' || row.person === null) return null
      // Asked for once already, or taken off Kith: it links it itself, or never.
      if (row.kith_campaign_id === null && row.kith_asked_id !== null) return null
      return {
        siteCampaignId: row.campaign_id,
        name,
        gm: row.person,
        linked: row.kith_campaign_id,
        picked: row.pick,
        site: await sideOf(sql, id, row.campaign_id)
      }
    },
    waits: async (id, campaignId) =>
      (await sql.first(
        'update live_tables set kith_asked_id = ? where id = ? returning id',
        campaignId,
        id
      )) !== null,
    dropPick: async id => {
      await sql.run(
        `delete from kith_picks where exists (select 1 from live_tables t where t.id = ?
           and t.owner_id = kith_picks.account_id and t.campaign_id = kith_picks.campaign_id)`,
        id
      )
    }
  }
}

type Linking = {
  campaign_id: string
  name: string
  kith_campaign_id: string | null
  kith_asked_id: string | null
  person: string | null
  pick: string | null
}

/** Link table `id` as its GM, on the campaign they picked for it or a new one. Never throws. */
export const linkUp = (deps: KithDeps, id: string, options?: { retry?: number | null }) =>
  linkOnKith(deps.kith, keptTables(deps), id, options)

/** Just named here: its GM may still be typing, and the address Kith makes keeps the name. */
export const NAMING_MS = 10_000

/** {@link linkUp}, once a first name has been left alone a while. */
export async function linkNamed(deps: KithDeps, id: string, wait: number): Promise<void> {
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
  await linkUp(deps, id)
}
