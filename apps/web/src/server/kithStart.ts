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
 * The steps are the kit's, the same on every game site (`./kithTables.ts`).
 */

import type { KithBinding } from 'kithtown/client'
import {
  type KithStart,
  KithStartRefusal,
  type KithStartRefusalCode,
  ProvisionRefusal
} from 'kithtown/kith/worker'
import type { Campaign } from '../campaigns/campaign'
import { newId } from '../lib/newId'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { starterOf } from './kithChange'
import { kithOf, tablesOnKith } from './kithTables'
import { CAMPAIGN_ID, MAX_CAMPAIGNS, nameOf } from './newTable'
import type { TableRooms } from './tables'

export type { KithStart }

/** What starting a campaign refuses with: the GM's words. */
export const START_REFUSALS = {
  away: 'Kith.town is down, so you can’t start a campaign. Try again soon.',
  notLinked:
    'Campaigns are kept on Kith.town: reload this page, then link your account to start one.',
  unknown:
    'You have no open Kith.town account, and campaigns are kept there. Sign in at kith.town, then sign out here and in again to start one.',
  notFree:
    'That campaign can’t be linked: you don’t run it on Kith.town, it has ended, or it is on a game site already.',
  unsure:
    'Kith.town couldn’t link that campaign just now, so nothing was started. Try again later.',
  full: `An account holds ${MAX_CAMPAIGNS} campaigns at most`
} as const satisfies Record<KithStartRefusalCode, string> & Record<string, string>

type StartDeps = {
  sql: Sql
  rooms: TableRooms
  me: Identity
  now: number
  /** Kith's gateway; unbound (a test build), a campaign starts without it. */
  kith: KithBinding | undefined
  /** Work that outlives the answer. */
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

async function start(deps: StartDeps, fresh: string, picked?: string): Promise<Campaign> {
  const { sql, me } = deps
  const campaigns = kithOf(deps)
  const site = tablesOnKith(deps)
  const gm = { accountId: me.accountId, name: nameOf(me) }
  const made = await campaigns.start(
    starterOf(me),
    { siteCampaignId: fresh, picked },
    async (id, name) => {
      const campaign = { siteCampaignId: id, name: name ?? '', gm }
      // Made before and deleted since: this press is for another.
      const again = { ...campaign, siteCampaignId: newId() }
      const key = (await site.make(campaign)) ?? (await site.make(again))
      if (key === null) throw new Error(`campaign ${id} was deleted as it was made`)
      return key
    }
  )
  // Linked before it is shown, with whoever plays in it. A miss waits for Kith's hourly run.
  if (picked !== undefined) await campaigns.link(made, { pick: picked, retry: null })
  const saved = await sql.first<{ body: string }>(
    `select c.body from campaigns c join live_tables t on t.owner_id = c.account_id
       and t.campaign_id = c.id where t.id = ? and c.deleted_at is null`,
    made
  )
  if (saved === null) throw new Error('that campaign was deleted as it was made')
  return JSON.parse(saved.body) as Campaign
}

const refused = (error: unknown): Response => {
  if (error instanceof KithStartRefusal)
    return json({ errorMessage: START_REFUSALS[error.code] }, error.status)
  if (error instanceof ProvisionRefusal) return json({ errorMessage: error.message }, 409)
  throw error
}

/** The answer for `/api/campaigns/start/`, from a signed-in GM on this site's own page. */
export async function handleStart(request: Request, deps: StartDeps): Promise<Response | null> {
  try {
    if (request.method === 'GET') return json(await kithOf(deps).look(starterOf(deps.me)))
    if (request.method !== 'POST') return null
    const body = (await request.json().catch(() => null)) as {
      link?: unknown
      id?: unknown
      kithCampaignId?: unknown
    } | null
    if (body === null || typeof body !== 'object')
      return json({ errorMessage: 'Not a campaign' }, 400)
    if (body.link === true) return json(await kithOf(deps).look(starterOf(deps.me), { link: true }))
    const picked = body.kithCampaignId
    const id = picked === undefined && body.id !== undefined ? body.id : newId()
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
    await kithOf(deps).mayStart(starterOf(deps.me))
    return null
  } catch (error) {
    return refused(error)
  }
}
