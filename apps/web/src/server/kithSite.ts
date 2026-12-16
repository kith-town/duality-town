/**
 * Kith's door into Duality Town (docs/adr/006-kith-managed-tables.md): a GM who
 * makes a table on Kith and picks Daggerheart may have it made here too. Kith
 * calls `KithSite.provision` (`src/worker.ts`, a service binding only Kith's
 * Worker holds) with who the GM is on Discord and the Kith table, and gets back
 * the campaign's address here.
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
 * time. A GM can still make a campaign here alone, without Kith: nothing here
 * runs unless Kith asks.
 */
import { accountIdOf, saveAccount } from 'kithtown/worker/auth'
import { newCampaign, uid } from '../campaigns/campaign'
import { MAX_NAME } from '../table/protocol'
import { MAX_CAMPAIGNS } from './campaigns'
import type { Sql } from './db'
import { MAX_TABLES, randomToken, type TableRooms, tableId, wake } from './tables'

export const SITE_ORIGIN = 'https://duality.town'

/** What Kith knows of the GM and the table they made there. */
export type ProvisionInput = {
  /** The GM's Discord id: the one key both products share. */
  discordId: string
  /**
   * Their Discord username, when Kith knows it: an account made ahead for it
   * here (`waitingFor`) is theirs, as their first sign-in would claim it.
   */
  username?: string | undefined
  /** Their name and avatar on Discord, as Kith last saw them. */
  name: string
  avatarUrl: string | null
  /** The Kith table's campaign id, and its name. */
  kithCampaignId: string
  campaignName: string
}

/** The campaign made (or found) here for a Kith table. */
export type Provisioned = {
  campaignId: string
  tableId: string
  /** The GM's page for the campaign. */
  url: string
}

/** Why provisioning refused. Kith shows the GM the message. */
export class ProvisionRefusal extends Error {
  override name = 'ProvisionRefusal'
}

const DISCORD_ID = /^\d{1,20}$/
/** A Discord username (lowercase, 2 to 32 of letters, digits, `_` and `.`). */
const USERNAME = /^[a-z0-9_.]{2,32}$/
/** Kith's campaign ids (`kithtown/client`'s `kithCampaignId`). */
const KITH_CAMPAIGN_ID = /^[A-Za-z0-9_-]{1,64}$/

type Linked = { id: string; campaign_id: string }

const campaignUrl = (campaignId: string) => `${SITE_ORIGIN}/campaigns/g/${campaignId}/`

/** The GM's account: the one their Discord id signs in to, made now if they have none. */
async function accountOf(sql: Sql, input: ProvisionInput, now: number): Promise<string> {
  const known = await accountIdOf(sql, input.discordId, input.username)
  if (known !== null) {
    const row = await sql.first<{ discord_id: string | null }>(
      'select discord_id from accounts where account_id = ?',
      known,
    )
    // Made ahead for their username: claimed now, under their Discord id, as sign-in claims it.
    if (row !== null && row.discord_id !== input.discordId)
      await saveAccount(
        sql,
        {
          accountId: known,
          discordId: input.discordId,
          name: input.name.trim() || null,
          avatarUrl: input.avatarUrl,
          email: null,
        },
        now,
        true,
      )
    return known
  }
  const accountId = crypto.randomUUID()
  try {
    await saveAccount(
      sql,
      {
        accountId,
        discordId: input.discordId,
        name: input.name.trim() || null,
        avatarUrl: input.avatarUrl,
        email: null,
      },
      now,
    )
    return accountId
  } catch (error) {
    // Made at the same moment by a sign-in or another call: theirs stands.
    const made = await accountIdOf(sql, input.discordId)
    if (made === null) throw error
    return made
  }
}

/** The input, checked: an RPC caller's types are not enforced on the wire. */
function checked(input: ProvisionInput): ProvisionInput {
  const { discordId, username, name, avatarUrl, kithCampaignId, campaignName } = input ?? {}
  if (typeof discordId !== 'string' || !DISCORD_ID.test(discordId))
    throw new ProvisionRefusal('Not a Discord account')
  if (typeof kithCampaignId !== 'string' || !KITH_CAMPAIGN_ID.test(kithCampaignId))
    throw new ProvisionRefusal('Not a Kith table')
  if (typeof campaignName !== 'string' || campaignName.trim() === '')
    throw new ProvisionRefusal('A campaign needs a name')
  return {
    discordId,
    kithCampaignId,
    campaignName,
    ...(typeof username === 'string' && USERNAME.test(username) ? { username } : {}),
    name: typeof name === 'string' ? name : '',
    avatarUrl: typeof avatarUrl === 'string' && avatarUrl.startsWith('https://') ? avatarUrl : null,
  }
}

/** The live table this account linked to the Kith table first. */
function linkedTable(sql: Sql, accountId: string, kithCampaignId: string): Promise<Linked | null> {
  return sql.first<Linked>(
    `select id, campaign_id from live_tables where owner_id = ? and kith_campaign_id = ?
     order by created_at, id limit 1`,
    accountId,
    kithCampaignId,
  )
}

/** A new campaign's body, as the Campaigns app makes one. */
const campaignBody = (id: string, name: string, now: number) =>
  JSON.stringify({ ...newCampaign(id), name, createdAt: now, updatedAt: now })

/**
 * Make the GM's account, campaign and linked live table here for a Kith table,
 * or find them. A call that fails making its table leaves no campaign, two
 * calls at once leave one campaign, and a table found already is answered as it is: its
 * campaign, whether saved here yet or only on the GM's device, is never written.
 */
export async function provision(
  sql: Sql,
  rooms: TableRooms,
  raw: ProvisionInput,
  now: number = Date.now(),
): Promise<Provisioned> {
  const input = checked(raw)
  const accountId = await accountOf(sql, input, now)

  // A table whose campaign the GM deleted here lets go of Kith, so a new one is made.
  await sql.run(
    `update live_tables set kith_campaign_id = null
     where owner_id = ? and kith_campaign_id = ? and exists (
       select 1 from campaigns c where c.account_id = live_tables.owner_id
         and c.id = live_tables.campaign_id and c.deleted_at is not null)`,
    accountId,
    input.kithCampaignId,
  )
  let linked = await linkedTable(sql, accountId, input.kithCampaignId)
  if (linked === null) {
    const campaigns = await sql.first<{ n: number }>(
      'select count(*) as n from campaigns where account_id = ? and deleted_at is null',
      accountId,
    )
    if ((campaigns?.n ?? 0) >= MAX_CAMPAIGNS)
      throw new ProvisionRefusal(`An account holds ${MAX_CAMPAIGNS} campaigns at most`)
    const tables = await sql.first<{ n: number }>(
      'select count(*) as n from live_tables where owner_id = ?',
      accountId,
    )
    if ((tables?.n ?? 0) >= MAX_TABLES)
      throw new ProvisionRefusal(`An account runs ${MAX_TABLES} tables at most`)
    const campaignId = uid()
    const table = tableId()
    const name = input.campaignName.trim().slice(0, MAX_NAME)
    // The campaign first, so a table made here always has one; a found table's is never written.
    await sql.run(
      `insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)`,
      accountId,
      campaignId,
      campaignBody(campaignId, name, now),
      now,
    )
    // Deleted as the Campaigns app deletes, so a device that already has it drops it too.
    const unmake = () =>
      sql.run(
        `update campaigns set body = '', updated_at = ?, deleted_at = ? where account_id = ? and id = ?`,
        now,
        now,
        accountId,
        campaignId,
      )
    try {
      // One statement, so of two calls at once only one links a table to the Kith table.
      await sql.run(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
         select ?, ?, ?, ?, ?, ?, ?, ?
         where not exists (select 1 from live_tables where owner_id = ? and kith_campaign_id = ?)`,
        table,
        accountId,
        campaignId,
        randomToken(18),
        name,
        input.name.trim() || 'Someone',
        now,
        input.kithCampaignId,
        accountId,
        input.kithCampaignId,
      )
    } catch (error) {
      await unmake()
      throw error
    }
    linked = await linkedTable(sql, accountId, input.kithCampaignId)
    // Another call linked a table first: the campaign made for this one goes.
    if (linked?.id !== table) await unmake()
    if (linked === null) throw new ProvisionRefusal('The table could not be made')
  }
  // The room opens as a table set up in the database alone does; one open already is left be.
  await wake(sql, linked.id, rooms)
  return {
    campaignId: linked.campaign_id,
    tableId: linked.id,
    url: campaignUrl(linked.campaign_id),
  }
}

/** A campaign made here alone, and the Kith table Kith has made for it since. */
export type AdoptInput = {
  /** Its GM's Discord id: whoever Kith made the table for. */
  discordId: string
  /** The campaign's id here (its page is `/campaigns/g/<id>/`). */
  campaignId: string
  kithCampaignId: string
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
export async function adopt(sql: Sql, raw: AdoptInput): Promise<Provisioned> {
  const { discordId, campaignId, kithCampaignId } = raw ?? {}
  if (typeof discordId !== 'string' || !DISCORD_ID.test(discordId))
    throw new ProvisionRefusal('Not a Discord account')
  if (typeof kithCampaignId !== 'string' || !KITH_CAMPAIGN_ID.test(kithCampaignId))
    throw new ProvisionRefusal('Not a Kith table')
  if (typeof campaignId !== 'string' || campaignId === '')
    throw new ProvisionRefusal('Not a campaign')
  // Not deleted here: a campaign kept only on the GM's device has no row, and is theirs too.
  const table = await sql.first<{ id: string; owner_id: string }>(
    `select t.id, t.owner_id from live_tables t join accounts a on a.account_id = t.owner_id
     where a.discord_id = ? and t.campaign_id = ? and not exists (
       select 1 from campaigns c where c.account_id = t.owner_id and c.id = t.campaign_id
         and c.deleted_at is not null)`,
    discordId,
    campaignId,
  )
  if (table === null)
    throw new ProvisionRefusal('They no longer run that campaign, or it has no table')
  // A table of theirs whose campaign was deleted here lets go of the Kith table, as
  // `provision` lets go.
  await sql.run(
    `update live_tables set kith_campaign_id = null
     where owner_id = ? and kith_campaign_id = ? and exists (
       select 1 from campaigns c where c.account_id = live_tables.owner_id
         and c.id = live_tables.campaign_id and c.deleted_at is not null)`,
    table.owner_id,
    kithCampaignId,
  )
  // One statement, so of two links at once only one holds the Kith table. Per GM, as
  // `provision` links: another GM's table on the same Kith table is theirs to keep.
  await sql.run(
    `update live_tables set kith_campaign_id = ? where id = ? and kith_campaign_id is null
       and not exists (select 1 from live_tables o
         where o.owner_id = ? and o.id != ? and o.kith_campaign_id = ?)`,
    kithCampaignId,
    table.id,
    table.owner_id,
    table.id,
    kithCampaignId,
  )
  const linked = await sql.first<{ kith_campaign_id: string | null }>(
    'select kith_campaign_id from live_tables where id = ?',
    table.id,
  )
  if (linked?.kith_campaign_id !== kithCampaignId)
    throw new ProvisionRefusal('That campaign or Kith table is linked to another')
  return { campaignId, tableId: table.id, url: campaignUrl(campaignId) }
}

/** What `KithSite.account` answers Kith: whether a Discord id has an account here, and where it is managed. */
export type SiteAccount = { held: boolean; url: string }

/** Where a player downloads or deletes their account here (`pages/account.astro`). */
export const ACCOUNT_PAGE = 'https://duality.town/account/'

/** Whether `discordId` signs in to an account here. Nothing of the account crosses but `held`. */
export async function siteAccount(sql: Sql, discordId: unknown): Promise<SiteAccount> {
  const found =
    typeof discordId === 'string' && discordId !== ''
      ? await sql.first<{ account_id: string }>(
          'select account_id from accounts where discord_id = ?',
          discordId,
        )
      : null
  return { held: found !== null, url: ACCOUNT_PAGE }
}
