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
 * time. A campaign started here goes to Kith the other way (`./kithStart.ts`).
 */

import {
  adoptInput,
  isKithPerson,
  type AdoptInput as KithAdoptInput,
  kithNames,
  kithNamesHere,
  type ProvisionInput,
  ProvisionRefusal,
  provisionInput,
  type Seated,
  type SeatedInput,
  type SeatInput,
  type SiteAccount,
  seatedOf
} from 'kithtown/kith/worker'
import { accountForPerson, accountIdOfPerson, refreshProfile } from 'kithtown/worker/auth'
import { newCampaign, uid } from '../campaigns/campaign'
import { SITE_ORIGIN } from '../lib/site'
import { HAND_OFF } from './auth'
import type { Sql } from './db'
import { kept } from './kithName'
import { leaveRoom } from './kithSeats'
import { beingMade } from './kithStart'
import { keepSeatAnswer, tableFor } from './kithTable'
import { MAX_CAMPAIGNS, MAX_TABLES, randomToken, tableId } from './newTable'
import { MAX_SEATS, type TableRooms, wake } from './tables'

export type { ProvisionInput, SeatInput, SiteAccount }
export { ProvisionRefusal }

/** The campaign made (or found) here for a Kith table. */
export type Provisioned = {
  campaignId: string
  tableId: string
  /** The GM's page for the campaign. */
  url: string
}

type Linked = { id: string; campaign_id: string }

/** A table its GM took off Kith.town (`kith_off`): Kith hears this. */
const TAKEN_OFF = 'Its GM took that campaign off Kith.town'

/** Left here, which Kith has not heard yet (`seat_leaves`): Kith hears this. */
const LEFT = 'They left that table here'

const campaignUrl = (campaignId: string) => `${SITE_ORIGIN}/campaigns/g/${campaignId}/`

/**
 * Their account: the one any of Kith's names for them signs in to (their
 * Discord id, one made ahead for their username, or tied to their Kith account
 * without Discord), made now as their first sign-in would make it if need be.
 */
async function accountOf(
  sql: Sql,
  input: Omit<ProvisionInput, 'campaignName' | 'kithCampaignId'>,
  now: number
): Promise<string> {
  const names = await kithNamesHere(sql, [input.discordId, ...input.aliases])
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const made = await accountForPerson(
    sql,
    names,
    {
      name: input.name.trim() || null,
      avatarUrl: input.avatarUrl,
      ...(input.username ? { username: input.username } : {})
    },
    now,
    HAND_OFF
  )
  // Made ahead for their username and claimed now: the name Kith knows them by, as sign-in saves it.
  const named = await sql.first<{ name: string | null }>(
    'select name from accounts where account_id = ?',
    made.accountId
  )
  if (named !== null && named.name === null)
    await refreshProfile(
      sql,
      made.accountId,
      { name: input.name.trim() || null, avatarUrl: input.avatarUrl },
      now
    )
  return made.accountId
}

/**
 * Every account here that one of Kith's names for somebody signs in to, first
 * as sign-in would land (`kithNamesHere`). One person may hold two: one tied to Kith
 * from before they had Discord, and one Discord signed in to here.
 */
export async function accountsHere(
  sql: Sql,
  names: readonly string[],
  now: number = Date.now(),
  username?: string
): Promise<string[]> {
  const kith = await kithNamesHere(sql, names)
  if (kith.length === 0) return []
  const found = new Set<string>()
  const first = await accountIdOfPerson(sql, kith, HAND_OFF, undefined, now, username)
  if (first !== null) found.add(first)
  for (const name of kith) {
    const id = await accountIdOfPerson(sql, name, HAND_OFF, undefined, now, username)
    if (id !== null) found.add(id)
  }
  return [...found]
}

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
  raw: unknown,
  now: number = Date.now()
): Promise<Provisioned> {
  const input = provisionInput(raw, { withoutDiscord: true })
  const accountId = await accountOf(sql, input, now)
  // Every account of theirs here: a table one of them linked already is theirs.
  const others = await accountsHere(sql, [input.discordId, ...input.aliases], now)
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
  // Their table for it was taken off Kith.town since: Kith hears so, and nothing new is made.
  if (
    linked === null &&
    (await sql.first(
      `select 1 as off from kith_off where account_id in (${marks(owners.length)})
         and kith_campaign_id = ?`,
      ...owners,
      input.kithCampaignId
    )) !== null
  )
    throw new ProvisionRefusal(TAKEN_OFF)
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
    const campaignId = uid()
    const table = tableId()
    const name = kept(input.campaignName)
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
        input.name.trim() || 'Someone',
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

/** A campaign made here alone, and the Kith table Kith has made for it since. */
export type AdoptInput = {
  /** Its GM, as Kith names them (a Discord id, or `account:<id>`): whoever Kith made the table for. */
  discordId: string
  /** Their other names here, after Kith's own (`kithNames`). */
  aliases?: string[]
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
export async function adopt(sql: Sql, raw: unknown): Promise<Provisioned> {
  const checked: KithAdoptInput = adoptInput(raw, { idKey: 'campaignId', withoutDiscord: true })
  const { kithCampaignId } = checked
  const campaignId = checked.gameId
  // Their account, by any name Kith gives them.
  const owners = await accountsHere(sql, [checked.discordId, ...checked.aliases])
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
  if (
    (await sql.first(
      'select 1 as off from kith_off where account_id = ? and campaign_id = ?',
      table.owner_id,
      campaignId
    )) !== null
  )
    throw new ProvisionRefusal(TAKEN_OFF)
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
         where o.owner_id in (${marks(owners.length)}) and o.id != ? and o.kith_campaign_id = ?)
       and not exists (select 1 from kith_off where account_id = ? and campaign_id = ?)`,
    kithCampaignId,
    table.id,
    ...owners,
    table.id,
    kithCampaignId,
    table.owner_id,
    campaignId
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
 * Whether the person Kith names (`discordId`, then its `aliases`) signs in to
 * an account here. Nothing of the account crosses but `held`.
 */
export async function siteAccount(sql: Sql, input: unknown): Promise<SiteAccount> {
  const names = kithNames(input)
  const found = await accountsHere(sql, names)
  return { held: found.length > 0, url: ACCOUNT_PAGE }
}

/**
 * Seat a player who joined the Kith table on the live table linked to it here,
 * as its own invite would seat them: their account found by Discord id, or made
 * as their first sign-in would make it. Seating somebody seated already, or the
 * table's GM, changes nothing. Refused when nothing here is linked to that Kith
 * table, when more than one GM here links it, when its GM is not the `gm`
 * Kith checked (Kith asks `seated` first), or the table is full; the
 * table's own roster is the one written. Kith's roster is the one that counts:
 * only a player the GM took off here stays off, until the table's own invite
 * brings them back, and one who left here whom Kith has not heard leave
 * (`seat_leaves`), unless they followed an invite since (`invitedAt`).
 */
export async function seat(
  sql: Sql,
  rooms: TableRooms,
  raw: SeatInput,
  now: number = Date.now()
): Promise<Provisioned> {
  const names = kithNames(raw)
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const kithCampaignId = seatedOf(raw)?.kithCampaignId
  if (kithCampaignId === undefined) throw new ProvisionRefusal('Not a Kith table')
  // Only a table of the GM Kith checked: one handed on since, or a link gone stale, takes nobody.
  if (!isKithPerson(raw.gm))
    throw new ProvisionRefusal('That campaign’s GM here is not the one Kith checked')
  const table = await tableFor(sql, kithCampaignId, raw.gm)
  if (table === null)
    throw new ProvisionRefusal('No campaign of that GM here is linked to that Kith table')
  // Their account as sign-in would find it (by Discord id, or made ahead for their
  // username), read only: a refusal below leaves no account behind.
  const input = provisionInput(
    { ...raw, discordId: names[0], aliases: names.slice(1), kithCampaignId, campaignName: '-' },
    { withoutDiscord: true }
  )
  const known = await accountsHere(sql, names, now, input.username)
  const invitedAt = (Number.isFinite(raw.invitedAt) ? Number(raw.invitedAt) : 0) * 1000
  const answer = {
    campaignId: table.campaign_id,
    tableId: table.id,
    url: `${SITE_ORIGIN}/campaigns/t/${table.id}/`
  }
  // The GM (checked above to own it) never takes a seat, full or not.
  if (known.includes(table.owner_id)) return { ...answer, url: campaignUrl(table.campaign_id) }
  if (known.length > 0) {
    // A removal made here holds: only the table's own invite brings them back.
    const removed = await sql.first(
      `select 1 from seat_removals where table_id = ? and account_id in (${marks(known.length)})`,
      table.id,
      ...known
    )
    if (removed !== null) throw new ProvisionRefusal('The GM took them off that table here')
    const left = await sql.first(
      `select 1 from seat_leaves where table_id = ? and left_at >= ?
         and account_id in (${marks(known.length)})
         and not exists (select 1 from table_seats
           where table_id = ? and account_id in (${marks(known.length)}))`,
      table.id,
      invitedAt,
      ...known,
      table.id,
      ...known
    )
    if (left !== null) throw new ProvisionRefusal(LEFT)
    // By an invite followed since they left, seated below or not: Kith need not hear of that.
    await sql.run(
      `delete from seat_leaves where table_id = ? and left_at < ?
         and account_id in (${marks(known.length)})`,
      table.id,
      invitedAt,
      ...known
    )
  }
  const room = await sql.first<{ n: number; mine: number }>(
    `select count(*) as n, coalesce(sum(account_id in (${marks(known.length + 1)})), 0) as mine
     from table_seats where table_id = ?`,
    '',
    ...known,
    table.id
  )
  if ((room?.n ?? 0) >= MAX_SEATS && !room?.mine)
    throw new ProvisionRefusal(`A campaign seats ${MAX_SEATS} players at most`)
  const accountId = await accountOf(sql, input, now)
  // Their account came to be another since the checks above: seated unchecked, not now.
  if (known.length > 0 && !known.includes(accountId))
    throw new ProvisionRefusal('They signed in here just now: ask again')
  if (accountId === table.owner_id) return { ...answer, url: campaignUrl(table.campaign_id) }
  // Seated already under another account of theirs: nothing changes, as for anybody seated.
  if (room?.mine) {
    const here = await sql.first(
      'select 1 from table_seats where table_id = ? and account_id = ?',
      table.id,
      accountId
    )
    if (here === null) return answer
  }
  // One statement, so two seatings at once never seat a thirteenth player, and a
  // removal made a moment ago still holds.
  // `returning` says whether this call wrote the seat, so only its own is taken back below.
  const taken = await sql.first<{ account_id: string }>(
    `insert into table_seats (table_id, account_id, joined_at)
     select ?, ?, ? where (select count(*) from table_seats where table_id = ?) < ?
       and not exists (select 1 from seat_removals where table_id = ? and account_id = ?)
       and not exists (select 1 from seat_leaves
         where table_id = ? and account_id = ? and left_at >= ?)
     on conflict do nothing returning account_id`,
    table.id,
    accountId,
    now,
    table.id,
    MAX_SEATS,
    table.id,
    accountId,
    table.id,
    accountId,
    invitedAt
  )
  const seated = await sql.first<{ name: string | null }>(
    `select a.name from table_seats s join accounts a on a.account_id = s.account_id
     where s.table_id = ? and s.account_id = ?`,
    table.id,
    accountId
  )
  if (seated === null) {
    const removed = await sql.first(
      'select 1 from seat_removals where table_id = ? and account_id = ?',
      table.id,
      accountId
    )
    if (removed !== null) throw new ProvisionRefusal('The GM took them off that table here')
    const left = await sql.first(
      'select 1 from seat_leaves where table_id = ? and account_id = ? and left_at >= ?',
      table.id,
      accountId,
      invitedAt
    )
    if (left !== null) throw new ProvisionRefusal(LEFT)
    throw new ProvisionRefusal(`A campaign seats ${MAX_SEATS} players at most`)
  }
  try {
    await rooms(table.id).seat({ accountId, name: (seated.name ?? '').trim() || 'Someone' })
  } catch (error) {
    // The room didn't take them: the seat this call wrote (its `joined_at`) goes too, so
    // Kith may ask again, and the room is told, so the two agree.
    if (taken !== null) {
      await sql.run(
        'delete from table_seats where table_id = ? and account_id = ? and joined_at = ?',
        table.id,
        accountId,
        now
      )
      await leaveRoom(sql, rooms, { tableId: table.id, accountId }).catch(() => undefined)
    }
    throw error
  }
  // Taken off here while the room was seating them: the room follows.
  const still = await sql.first(
    'select 1 from table_seats where table_id = ? and account_id = ?',
    table.id,
    accountId
  )
  if (still === null) {
    await leaveRoom(sql, rooms, { tableId: table.id, accountId })
    throw new ProvisionRefusal('They came off that table here just now')
  }
  // Kith seated them there: opening the table never asks it again for this Kith table.
  // Best effort: the seat here stands whether or not its answer is kept.
  await keepSeatAnswer(sql, table.id, accountId, kithCampaignId, { asked: now }).catch(error =>
    console.warn('[kith] seat answer not kept', table.id, error)
  )
  return answer
}

/**
 * Whether `discordId` is seated as a player on the live table here of the GM
 * whose linked table was made last, and that GM on Discord (so a GM who lost
 * the Kith table since seats nobody): how Kith checks this site's
 * word before it seats somebody there because they joined here.
 */
export async function seated(sql: Sql, raw: SeatedInput): Promise<Seated> {
  const asked = seatedOf(raw)
  if (asked === null) return { seated: false, gm: null }
  const { names, kithCampaignId } = asked
  // The table of the GM who linked it last, as `seat` would be asked to seat them on.
  const table = await tableFor(sql, kithCampaignId)
  if (table === null) return { seated: false, gm: null }
  // By any name Kith gives them; nobody here signs in as them, and they sit nowhere.
  const accounts = await accountsHere(sql, names)
  if (accounts.length === 0) return { seated: false, gm: table.gm }
  const row = await sql.first<{ seated: number }>(
    `select exists (select 1 from table_seats where table_id = ?
       and account_id in (${marks(accounts.length)})) as seated`,
    table.id,
    ...accounts
  )
  return { seated: row?.seated === 1, gm: table.gm }
}
