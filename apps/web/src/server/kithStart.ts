/**
 * Starting a campaign needs Kith.town (docs/adr/006-kith-managed-tables.md):
 * campaigns are kept there, so a GM links their account first, once, and none
 * starts while Kith.town isn't answering. The Campaigns page asks before it
 * starts one, and this refuses the same, so no page can go round it.
 *
 *   - `GET /api/campaigns/start/` → `{ linked, away, tables }`: whether this
 *     account is linked, whether Kith.town answers, and the campaigns they run
 *     there that no game site has.
 *   - `POST /api/campaigns/start/` `{ link: true }` → links them; answered as the GET.
 *   - `POST /api/campaigns/start/` `{ id?, kithCampaignId? }` → makes the campaign,
 *     with its live table, on the Kith.town campaign they picked or a new one.
 *     Asked again after an answer that got lost, it answers the one it made: a new
 *     one by the press's own `id`, a pick by itself, remembered for a while.
 *
 * A campaign saved here for the first time by a device (`PUT`, an imported one)
 * must pass the same (`mayKeepNew`), unless it was made before linking was asked for.
 *
 * Kith notes a pick under the new campaign's id before anything is made here,
 * so one it won't take leaves nothing to undo, and links the two just after
 * (`KithSite.adopt`).
 */

import type { KithBinding, TablesToLink } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import { siteGateway } from 'kithtown/kith/worker'
import { type Campaign, newCampaign, uid } from '../campaigns/campaign'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { setUpOnKith } from './kith'
import { kept } from './kithName'
import { kithKnows } from './kithTable'
import { CAMPAIGN_ID, MAX_CAMPAIGNS, MAX_TABLES, nameOf, randomToken, tableId } from './newTable'

/** What starting a campaign refuses with: the GM's words. */
export const START_REFUSALS = {
  away: 'Kith.town isn’t answering just now. Campaigns are kept there, so you can’t start one until it’s back. Try again soon.',
  notLinked:
    'Campaigns are kept on Kith.town: reload this page, then link your account to start one.',
  unknown:
    'You have no open Kith.town account, and campaigns are kept there. Sign in at kith.town, then sign out here and in again to start one.',
  notFree:
    'That campaign can’t be linked: you don’t run it on Kith.town, it has ended, or it is on a game site already.',
  unsure:
    'Kith.town couldn’t link that campaign just now, so nothing was started. Try again later.',
  full: `An account holds ${MAX_CAMPAIGNS} campaigns at most`
} as const

/** What the page draws the dialog from. */
export type KithStart = {
  /** They linked their account already. */
  linked: boolean
  /** Kith.town isn't answering: nothing can start. */
  away: boolean
  /** The campaigns they run there that no game site has. */
  tables: TablesToLink['campaigns']
}

type StartDeps = {
  sql: Sql
  me: Identity
  now: number
  /** Kith's gateway; unbound (a test build), a campaign starts without it. */
  kith: KithBinding | undefined
  /** Work that outlives the answer. */
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

class Refusal extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

/** Kith's answers under 500 that are not a no: too slow, too many. */
const BUSY = new Set([408, 429])
const isRefused = (error: unknown): error is KithError =>
  error instanceof KithError && error.status < 500 && !BUSY.has(error.status)

/** How long a pick that made nothing is offered from here, and one that made a campaign answers it. */
const OFFERED_MS = 2 * 60 * 60_000
/** How long a campaign may take to be made once Kith has noted the pick for it. */
const MAKING_MS = 2 * 60_000

/** That a pick's campaign is made, or was and is deleted since. */
const MADE = `exists (select 1 from campaigns c
  where c.account_id = kith_picks.account_id and c.id = kith_picks.campaign_id)`

/** The campaigns they could pick, or null while Kith isn't answering. Refuses whoever has no open account there. */
async function tablesOf(
  { sql, me, now }: StartDeps,
  kith: KithBinding
): Promise<KithStart['tables'] | null> {
  if (!(await kithKnows(sql, me.discordId))) throw new Refusal(START_REFUSALS.unknown, 403)
  try {
    const { campaigns } = await siteGateway(kith, me.discordId).tablesToLink()
    // Kith leaves out one it noted for a campaign that then wasn't made, until it asks for that
    // campaign (its hourly sweep): still theirs to start, for the time that takes.
    const picks = await sql.all<KithStart['tables'][number]>(
      `select kith_campaign_id as "campaignId", name from kith_picks
       where account_id = ? and picked_at > ? and not ${MADE} order by picked_at desc`,
      me.accountId,
      now - OFFERED_MS
    )
    const listed = new Set(campaigns.map(one => one.campaignId))
    return [...campaigns, ...picks.filter(one => !listed.has(one.campaignId))]
  } catch (error) {
    // Kith has no account for them, or they deleted it: nothing would be kept there.
    if (error instanceof KithError && error.status === 403)
      throw new Refusal(START_REFUSALS.unknown, 403)
    console.warn('[kith] could not be asked before a campaign', error)
    return null
  }
}

const isLinked = async (sql: Sql, me: Identity): Promise<boolean> =>
  (await sql.first('select 1 as linked from kith_linked where account_id = ?', me.accountId)) !==
  null

async function look(deps: StartDeps, link: boolean): Promise<KithStart> {
  const { sql, me, now, kith } = deps
  if (kith === undefined) return { linked: true, away: false, tables: [] }
  const tables = await tablesOf(deps, kith)
  if (link && tables !== null)
    await sql.run(
      'insert into kith_linked (account_id, linked_at) values (?, ?) on conflict do nothing',
      me.accountId,
      now
    )
  return { linked: await isLinked(sql, me), away: tables === null, tables: tables ?? [] }
}

/** Refuses unless they are linked with Kith answering; what they could pick there. */
async function mayStart(deps: StartDeps, kith: KithBinding): Promise<KithStart['tables']> {
  if (!(await isLinked(deps.sql, deps.me))) throw new Refusal(START_REFUSALS.notLinked, 403)
  const tables = await tablesOf(deps, kith)
  if (tables === null) throw new Refusal(START_REFUSALS.away, 503)
  return tables
}

/**
 * Whether campaign `id` is being made just now on a picked campaign, so `adopt`
 * has Kith ask again.
 */
export async function beingMade(
  sql: Sql,
  accounts: readonly string[],
  id: string,
  now: number = Date.now()
): Promise<boolean> {
  if (accounts.length === 0) return false
  const row = await sql.first(
    `select 1 as making from kith_picks where campaign_id = ? and picked_at > ?
       and account_id in (${accounts.map(() => '?').join(', ')})`,
    id,
    now - MAKING_MS,
    ...accounts
  )
  return row !== null
}

/** The id to make the picked campaign under: `fresh`, or an earlier try's that made nothing. */
async function pickedFor(
  { sql, me, now }: StartDeps,
  { campaignId, name }: KithStart['tables'][number],
  fresh: string
): Promise<string> {
  // Made, so this is a new one: that id is taken.
  await sql.run(`delete from kith_picks where account_id = ? and ${MADE}`, me.accountId)
  const row = await sql.first<{ campaign_id: string }>(
    `insert into kith_picks (account_id, kith_campaign_id, campaign_id, name, picked_at)
     values (?, ?, ?, ?, ?)
     on conflict (account_id, kith_campaign_id) do update set picked_at = excluded.picked_at
     returning campaign_id`,
    me.accountId,
    campaignId,
    fresh,
    name,
    now
  )
  return row?.campaign_id ?? fresh
}

/** Kith notes the pick as campaign `id`'s, or this refuses and makes nothing. */
async function notePick(
  { sql, me }: StartDeps,
  kith: KithBinding,
  id: string,
  { campaignId, name }: KithStart['tables'][number]
): Promise<void> {
  const note = () =>
    siteGateway(kith, me.discordId).siteCampaign({
      siteCampaignId: id,
      name: kept(name),
      campaignId
    })
  try {
    // Asked again after a stumble: Kith answers the same pick the same way.
    await note().catch(error => {
      if (isRefused(error)) throw error
      return note()
    })
  } catch (error) {
    console.warn('[kith] a picked campaign was not noted', id, error)
    if (!isRefused(error)) throw new Refusal(START_REFUSALS.unsure, 503)
    await sql.run(
      'delete from kith_picks where account_id = ? and campaign_id = ?',
      me.accountId,
      id
    )
    throw new Refusal(START_REFUSALS.notFree, 409)
  }
}

/** A new campaign of theirs, saved, with its live table: either is left as it is where it stands already. */
async function make({ sql, me, now }: StartDeps, id: string, name: string): Promise<Campaign> {
  const fresh: Campaign = { ...newCampaign(id), name, createdAt: now, updatedAt: now }
  await sql.run(
    `insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)
     on conflict do nothing`,
    me.accountId,
    id,
    JSON.stringify(fresh),
    now
  )
  const saved = await sql.first<{ body: string }>(
    'select body from campaigns where account_id = ? and id = ? and deleted_at is null',
    me.accountId,
    id
  )
  if (saved === null) throw new Error(`campaign ${id} was deleted as it was made`)
  const campaign = JSON.parse(saved.body) as Campaign
  await sql.run(
    `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
     values (?, ?, ?, ?, ?, ?, ?) on conflict do nothing`,
    tableId(),
    me.accountId,
    id,
    randomToken(18),
    kept(campaign.name),
    nameOf(me),
    now
  )
  return campaign
}

/** The campaign an earlier try of the same press made, if its answer got lost: its id, and whether it is deleted since. */
async function madeBefore({ sql, me, now }: StartDeps, fresh: string, picked: string | undefined) {
  const pick =
    picked === undefined
      ? null
      : await sql.first<{ id: string }>(
          `select campaign_id as id from kith_picks
           where account_id = ? and kith_campaign_id = ? and picked_at > ?`,
          me.accountId,
          picked,
          now - OFFERED_MS
        )
  return sql.first<{ id: string; deleted: number }>(
    `select id, deleted_at is not null as deleted from campaigns
     where account_id = ? and id = ?`,
    me.accountId,
    pick?.id ?? fresh
  )
}

/** The id and name to make it with, once nothing stands in the way: a pick is noted on Kith.town by then. */
async function cleared(
  deps: StartDeps,
  fresh: string,
  picked: string | undefined
): Promise<{ id: string; name: string }> {
  const { sql, me, kith } = deps
  const tables = kith === undefined ? [] : await mayStart(deps, kith)
  // Pressed twice, the first may have made it while Kith was asked.
  const since = picked === undefined ? null : await madeBefore(deps, fresh, picked)
  if (since && !since.deleted) return { id: since.id, name: '' }
  const held = await sql.first<{ campaigns: number; tables: number }>(
    `select (select count(*) from campaigns where account_id = ?1 and deleted_at is null) as campaigns,
       (select count(*) from live_tables where owner_id = ?1) as tables`,
    me.accountId
  )
  if ((held?.campaigns ?? 0) >= MAX_CAMPAIGNS || (held?.tables ?? 0) >= MAX_TABLES)
    throw new Refusal(START_REFUSALS.full, 409)
  if (picked === undefined) return { id: fresh, name: '' }
  const table = tables.find(one => one.campaignId === picked)
  if (kith === undefined || table === undefined) throw new Refusal(START_REFUSALS.notFree, 409)
  const id = await pickedFor(deps, table, fresh)
  await notePick(deps, kith, id, table)
  return { id, name: kept(table.name) }
}

async function start(deps: StartDeps, fresh: string, picked?: string): Promise<Campaign> {
  const { sql, me, kith, waitUntil } = deps
  const before = await madeBefore(deps, fresh, picked)
  const { id, name } =
    before && !before.deleted
      ? { id: before.id, name: '' }
      : await cleared(deps, before ? uid() : fresh, picked)
  const campaign = await make(deps, id, name)
  if (picked === undefined) return campaign
  // Kith links it now, though it may have asked too early or let go of the pick meanwhile.
  const table = await sql.first<{ id: string }>(
    'select id from live_tables where owner_id = ? and campaign_id = ?',
    me.accountId,
    id
  )
  const linking = table && setUpOnKith(sql, kith, me, { id: table.id, pick: picked })
  if (linking && waitUntil) waitUntil(linking.then(() => askAgain(deps, table.id, picked)))
  else await linking
  return campaign
}

/** How long Kith may still hold a pick it came for before the campaign was there. */
const HELD_MS = 3_000

/** Asks Kith once more to link a pick it hasn't: held as it was asked, it comes back only at its hourly sweep. */
async function askAgain({ sql, me, kith }: StartDeps, table: string, picked: string) {
  await new Promise(resolve => setTimeout(resolve, HELD_MS))
  const row = await sql.first<{ campaign_id: string; name: string }>(
    'select campaign_id, name from live_tables where id = ? and kith_campaign_id is null',
    table
  )
  if (row === null || kith === undefined) return
  const ask = { siteCampaignId: row.campaign_id, name: row.name, campaignId: picked }
  await siteGateway(kith, me.discordId)
    .siteCampaign(ask)
    .catch(error => console.warn('[kith] a pick waits for the hourly sweep', table, error))
}

const refused = (error: unknown): Response => {
  if (error instanceof Refusal) return json({ errorMessage: error.message }, error.status)
  throw error
}

/** The answer for `/api/campaigns/start/`, from a signed-in GM on this site's own page. */
export async function handleStart(request: Request, deps: StartDeps): Promise<Response | null> {
  try {
    if (request.method === 'GET') return json(await look(deps, false))
    if (request.method !== 'POST') return null
    const body = (await request.json().catch(() => null)) as {
      link?: unknown
      id?: unknown
      kithCampaignId?: unknown
    } | null
    if (body === null || typeof body !== 'object')
      return json({ errorMessage: 'Not a campaign' }, 400)
    if (body.link === true) return json(await look(deps, true))
    const picked = body.kithCampaignId
    const id = picked === undefined && body.id !== undefined ? body.id : uid()
    if (
      (picked !== undefined && typeof picked !== 'string') ||
      typeof id !== 'string' ||
      !CAMPAIGN_ID.test(id)
    )
      return json({ errorMessage: 'Not a campaign' }, 400)
    // Finished though the page closes: Kith may have noted the pick by then.
    const made = start(deps, id, picked)
    deps.waitUntil?.(made.catch(() => undefined))
    return json({ campaign: await made })
  } catch (error) {
    return refused(error)
  }
}

/**
 * Why a campaign a device saves here for the first time can't be, or null: it was
 * made (`createdAt`) before linking was asked for, or they may start one.
 */
export async function mayKeepNew(deps: StartDeps, createdAt: unknown): Promise<Response | null> {
  if (deps.kith === undefined) return null
  const rule = await deps.sql.first<{ since: number }>('select since from kith_required')
  if (rule === null || (typeof createdAt === 'number' && createdAt < rule.since)) return null
  try {
    await mayStart(deps, deps.kith)
    return null
  } catch (error) {
    return refused(error)
  }
}
