/**
 * An account's saved campaigns (`/api/campaigns`), in D1
 * (`migrations/0003_campaigns.sql`), saved and listed as `savedItems.ts` says, and:
 *
 *   - A new one needs its GM linked to Kith.town (`./kithStart.ts`).
 *   - `/api/campaigns/start` → starting one (`./kithStart.ts`).
 *     A campaign linked to Kith.town keeps its name there (`PUT /api/tables/<id>/name/`
 *     changes it), so a save of one never renames it.
 *   - A deleted one takes its table with it; one linked to Kith.town goes only once it is
 *     off there (`./tableClose.ts`).
 */

import type { KithBinding } from 'kithtown/client'
import type { Identity } from './auth/index'
import type { SavedSql, Sql } from './db'
import { handleStart, mayKeepNew } from './kithStart'
import { type KithDeps, linkNamed, NAMING_MS } from './kithTables'
import { MAX_CAMPAIGNS } from './newTable'
import { forGood, handleSaved, isSaved } from './savedItems'
import { closeCampaignTable } from './tableClose'
import type { TableRooms } from './tables'

export const CAMPAIGNS_PATH = '/api/campaigns'
/** A campaign with a long session log is tens of kilobytes; this leaves room. */
export const MAX_BODY_BYTES = 256 * 1024

export type CampaignsAnswer = { campaigns: unknown[]; deleted: string[] }

/** The answer for an `/api/campaigns*` request, or `null` for a path that is not one. */
export function handleCampaigns(
  request: Request,
  sql: SavedSql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms,
  now = Date.now(),
  kith?: KithBinding,
  /** The request's `waitUntil`: work that outlives the answer (linking to Kith.town). */
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response | null> {
  const deps: KithDeps = { sql, rooms, kith, waitUntil }
  return handleSaved(request, sql, who, now, {
    table: 'campaigns',
    one: 'campaign',
    maxBytes: MAX_BODY_BYTES,
    most: MAX_CAMPAIGNS,
    isOne: isSaved,
    other: (id, me) =>
      id === 'start' ? handleStart(request, CAMPAIGNS_PATH, deps, me) : undefined,
    async refuseNew(me, body) {
      const refusal = await mayKeepNew(deps, me, body.createdAt)
      // A 403 waits here until the GM is linked (`notYet`).
      return refusal?.status === 403 ? refusal : forGood(refusal)
    },
    // Kith.town's name for it, which the body keeps whatever it says.
    async keep(me, body) {
      const table = await tableOf(sql, me.accountId, body.id)
      return table?.linked ? { ...body, name: table.name } : body
    },
    // Its first name, so Kith.town can have it now, once the rest of it is typed.
    async saved(me, before, after) {
      if (before !== undefined && nameIn(before) !== '') return
      const table = await tableOf(sql, me.accountId, (JSON.parse(after) as { id: string }).id)
      if (!table || table.linked) return
      const linking = linkNamed(deps, table.id, waitUntil ? NAMING_MS : 0)
      if (waitUntil) waitUntil(linking)
      else await linking
    },
    deleting: async (me, id) => forGood(await closeCampaignTable(deps, me, id))
  })
}

const nameIn = (body: string): string => {
  const { name } = JSON.parse(body) as { name?: unknown }
  return typeof name === 'string' ? name.trim() : ''
}

const tableOf = (sql: Sql, owner: string, campaignId: string) =>
  sql.first<{ id: string; name: string; linked: string | null }>(
    `select t.id, t.name, k.kith_campaign_id as linked
     from live_tables t left join kith_campaigns k on k.id = t.id
     where t.owner_id = ? and t.campaign_id = ?`,
    owner,
    campaignId
  )
