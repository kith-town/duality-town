/**
 * Kith's campaigns, made or linked here (docs/adr/006-kith-managed-tables.md), for
 * `KithSite.link` (`./kithLink.ts`): `provision` makes one, `adopt` links one the GM has.
 *
 * Provisioning makes, for that GM:
 *
 *   - their account, found again by Discord id, or made as their first sign-in
 *     would make it (`kithtown/worker/auth`), so signing in later lands on it;
 *   - a campaign named for the Kith table (the same body the Campaigns app makes);
 *   - its live table, already linked to the Kith table, so the campaign page
 *     shows the Kith side at once.
 *
 * Asking twice for the same Kith table answers the campaign made the first
 * time. A campaign started here goes to Kith the other way (`./kithStart.ts`).
 */

import {
  accountForKith,
  accountsOfKith,
  type KithLinkAsk,
  type KithPersonInput,
  ProvisionRefusal,
  type SiteAccount
} from 'kithtown/kith/worker'
import { newId } from '../lib/newId'
import { SITE_ORIGIN } from '../lib/site'
import { KITH_PEOPLE } from './auth'
import type { Sql } from './db'
import { kept } from './kithName'
import { beingMade } from './kithStart'
import { campaignBody, MAX_CAMPAIGNS, MAX_TABLES, randomToken, tableId } from './newTable'
import { type TableRooms, wake } from './tables'

export type { SiteAccount }
export { ProvisionRefusal }

/** The campaign made (or found) here for a Kith table. */
export type Provisioned = {
  campaignId: string
  tableId: string
  /** The GM's page for the campaign. */
  url: string
}

type Linked = { id: string; campaign_id: string }

export const campaignUrl = (campaignId: string) => `${SITE_ORIGIN}/campaigns/g/${campaignId}/`

/** `?, ?, …` for `n` values. */
export const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ')

/** The live table these accounts (one person's) linked to the Kith table first. */
function linkedTable(
  sql: Sql,
  accountIds: readonly string[],
  kithCampaignId: string
): Promise<Linked | null> {
  return sql.first<Linked>(
    `select id, campaign_id from live_tables
     where owner_id in (${marks(accountIds.length)}) and kith_campaign_id = ?
     order by created_at, id limit 1`,
    ...accountIds,
    kithCampaignId
  )
}

/**
 * Make the GM's account, campaign and linked live table here for a Kith table,
 * or find them. A call that fails making its table leaves no campaign, two
 * calls at once leave one campaign, and a table found already is answered as it is: its
 * campaign, whether saved here yet or only on the GM's device, is never written.
 */
export async function provision(
  sql: Sql,
  rooms: TableRooms,
  input: Pick<KithLinkAsk, 'gm' | 'kithCampaignId' | 'name'>,
  now: number = Date.now()
): Promise<Provisioned> {
  const { accountId } = await accountForKith(sql, input.gm, KITH_PEOPLE, now)
  // Every account of theirs here: a table one of them linked already is theirs.
  const others = await accountsOfKith(sql, input.gm, KITH_PEOPLE)
  const owners = [accountId, ...others.filter(id => id !== accountId)]

  // A table whose campaign the GM deleted here lets go of Kith, so a new one is made.
  await sql.run(
    `update live_tables set kith_campaign_id = null
     where owner_id in (${marks(owners.length)}) and kith_campaign_id = ? and exists (
       select 1 from campaigns c where c.account_id = live_tables.owner_id
         and c.id = live_tables.campaign_id and c.deleted_at is not null)`,
    ...owners,
    input.kithCampaignId
  )
  let linked = await linkedTable(sql, owners, input.kithCampaignId)
  if (linked === null) {
    const campaigns = await sql.first<{ n: number }>(
      'select count(*) as n from campaigns where account_id = ? and deleted_at is null',
      accountId
    )
    if ((campaigns?.n ?? 0) >= MAX_CAMPAIGNS)
      throw new ProvisionRefusal(`An account holds ${MAX_CAMPAIGNS} campaigns at most`)
    const tables = await sql.first<{ n: number }>(
      'select count(*) as n from live_tables where owner_id = ?',
      accountId
    )
    if ((tables?.n ?? 0) >= MAX_TABLES)
      throw new ProvisionRefusal(`An account runs ${MAX_TABLES} campaigns with players at most`)
    const campaignId = newId()
    const table = tableId()
    const name = kept(input.name)
    // The campaign first, so a table made here always has one; a found table's is never written.
    await sql.run(
      `insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)`,
      accountId,
      campaignId,
      campaignBody(campaignId, name, now),
      now
    )
    // Deleted as the Campaigns app deletes, so a device that already has it drops it too.
    const unmake = () =>
      sql.run(
        `update campaigns set body = '', updated_at = ?, deleted_at = ? where account_id = ? and id = ?`,
        now,
        now,
        accountId,
        campaignId
      )
    try {
      // One statement, so of two calls at once only one links a table to the Kith table.
      await sql.run(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
         select ?, ?, ?, ?, ?, ?, ?, ?
         where not exists (select 1 from live_tables
           where owner_id in (${marks(owners.length)}) and kith_campaign_id = ?)`,
        table,
        accountId,
        campaignId,
        randomToken(18),
        name,
        input.gm.name.trim() || 'Someone',
        now,
        input.kithCampaignId,
        ...owners,
        input.kithCampaignId
      )
    } catch (error) {
      await unmake()
      throw error
    }
    linked = await linkedTable(sql, owners, input.kithCampaignId)
    // Another call linked a table first: the campaign made for this one goes.
    if (linked?.id !== table) await unmake()
    if (linked === null) throw new ProvisionRefusal('The campaign could not be made')
  }
  // The room opens as a table set up in the database alone does; one open already is left be.
  await wake(sql, linked.id, rooms)
  return {
    campaignId: linked.campaign_id,
    tableId: linked.id,
    url: campaignUrl(linked.campaign_id)
  }
}

/**
 * Link a campaign made here alone (its live table) to the Kith table Kith made
 * for it from this site's own record (Kith's back-port, ADR-006). Kith asks
 * once, when its GM first signs in to Kith, and keeps the answer, so nothing
 * shows here before then and nothing here is asked again after. Only for a
 * campaign of theirs not deleted that has a live table, and never over what is
 * linked here: a table linked to another Kith table keeps it, as does a Kith
 * table another of their tables holds (per GM, as `provision` links), and Kith
 * is told why. A table already linked to
 * this Kith table answers as linked, so a call cut off and asked again finishes.
 */
export async function adopt(
  sql: Sql,
  {
    campaignId,
    kithCampaignId,
    names
  }: Pick<KithLinkAsk, 'kithCampaignId' | 'names'> & {
    /** The campaign's id here (its page is `/campaigns/g/<id>/`). */
    campaignId: string
  }
): Promise<Provisioned> {
  // Their account, by any name Kith gives them.
  const owners = await accountsOfKith(sql, names, KITH_PEOPLE)
  // Not deleted here: a campaign kept only on the GM's device has no row, and is theirs too.
  const table =
    owners.length === 0
      ? null
      : await sql.first<{ id: string; owner_id: string }>(
          `select t.id, t.owner_id from live_tables t
           where t.owner_id in (${marks(owners.length)}) and t.campaign_id = ? and not exists (
             select 1 from campaigns c where c.account_id = t.owner_id and c.id = t.campaign_id
               and c.deleted_at is not null)
           order by t.created_at, t.id limit 1`,
          ...owners,
          campaignId
        )
  if (table === null) {
    // Not a refusal, which Kith would keep: it asks again.
    if (await beingMade(sql, owners, campaignId))
      throw new Error('that campaign is being made just now: ask again')
    throw new ProvisionRefusal('They no longer run that campaign, or it has no table')
  }
  // A table of theirs whose campaign was deleted here lets go of the Kith table, as
  // `provision` lets go.
  await sql.run(
    `update live_tables set kith_campaign_id = null
     where owner_id in (${marks(owners.length)}) and kith_campaign_id = ? and exists (
       select 1 from campaigns c where c.account_id = live_tables.owner_id
         and c.id = live_tables.campaign_id and c.deleted_at is not null)`,
    ...owners,
    kithCampaignId
  )
  // One statement, so of two links at once only one holds the Kith table. Per GM, as
  // `provision` links: another GM's table on the same Kith table is theirs to keep.
  await sql.run(
    `update live_tables set kith_campaign_id = ? where id = ? and kith_campaign_id is null
       and not exists (select 1 from live_tables o
         where o.owner_id in (${marks(owners.length)}) and o.id != ? and o.kith_campaign_id = ?)`,
    kithCampaignId,
    table.id,
    ...owners,
    table.id,
    kithCampaignId
  )
  const linked = await sql.first<{ kith_campaign_id: string | null }>(
    'select kith_campaign_id from live_tables where id = ?',
    table.id
  )
  if (linked?.kith_campaign_id !== kithCampaignId)
    throw new ProvisionRefusal('That campaign or Kith.town table is linked to another')
  return { campaignId, tableId: table.id, url: campaignUrl(campaignId) }
}

/** Where a player downloads or deletes their account here (`pages/account.astro`). */
export const ACCOUNT_PAGE: string = `${SITE_ORIGIN}/account/`

/**
 * Whether the person Kith names (`kithNames`) signs in to
 * an account here. Nothing of the account crosses but `held`.
 */
export async function siteAccount(sql: Sql, input: KithPersonInput): Promise<SiteAccount> {
  const found = await accountsOfKith(sql, input, KITH_PEOPLE)
  return { held: found.length > 0, url: ACCOUNT_PAGE }
}
