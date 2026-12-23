/**
 * An account's saved campaigns, in D1 (`migrations/0003_campaigns.sql`).
 *
 *   - `GET /api/campaigns` → `{ campaigns, deleted }`: every saved body, and
 *     the ids deleted on some device, so this one drops its copy.
 *   - `PUT /api/campaigns/<id>` → saves the body, unless the saved one is
 *     newer (`updatedAt`): the answer is the one kept, so the last edit wins
 *     and a stale device learns it lost. A save that names the copy it was edited
 *     from (`savedOn`) lands only on that copy, or is answered 412 with the newer one.
 *     A new one needs its GM linked to Kith.town (`./kithStart.ts`).
 *   - `/api/campaigns/start` → starting one (`./kithStart.ts`).
 *   - `DELETE /api/campaigns/<id>` → gone, for every device, its table with it, and Kith.town told.
 *
 * Campaigns already made keep working signed out, from the browser's own copy
 * (`src/campaigns/store.ts`); these routes answer 401 then.
 */

import type { KithBinding } from 'kithtown/client'
import { isForAnother } from '../lib/auth/paths'
import { savedOn } from '../lib/savedOn'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'
import { tellKithGone } from './kithAway'
import { NAMING_MS, tellNames } from './kithName'
import { handleStart, mayKeepNew, START_REFUSALS } from './kithStart'
import { MAX_CAMPAIGNS } from './newTable'
import { saveOn } from './saveOn'
import { closeCampaignTable, type TableRooms } from './tables'

export const CAMPAIGNS_PATH = '/api/campaigns'
/** A campaign with a long session log is tens of kilobytes; this leaves room. */
export const MAX_BODY_BYTES = 256 * 1024

const ID = /^[a-z0-9-]{4,40}$/

type Saved = { id: string; version: number; updatedAt: number; createdAt?: unknown }

type Row = { id: string; body: string; updated_at: number; deleted_at: number | null }

export type CampaignsAnswer = { campaigns: unknown[]; deleted: string[] }

/** The answer for an `/api/campaigns*` request, or `null` for a path that is not one. */
export async function handleCampaigns(
  request: Request,
  sql: Sql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms,
  now = Date.now(),
  kith?: KithBinding,
  /** The request's `waitUntil`: work that outlives the answer (telling Kith.town). */
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== CAMPAIGNS_PATH && !path.startsWith(`${CAMPAIGNS_PATH}/`)) return null
  const id = path.slice(CAMPAIGNS_PATH.length + 1)
  const method = request.method
  if (method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
  if (isForAnother(request, me.accountId))
    return json({ errorMessage: 'Another account is signed in' }, 409)

  // A name typed here that Kith.town has not taken yet, after the answer (`./kithName.ts`).
  const named = async (campaignId?: string) => {
    const telling = tellNames(kith, sql, me, campaignId, Date.now, waitUntil ? NAMING_MS : 0)
    if (waitUntil) waitUntil(telling)
    else await telling
  }
  if (id === '') {
    if (method !== 'GET') return null
    const answer = await list(sql, me.accountId)
    await named()
    return answer
  }
  const starting = { sql, me, now, kith, waitUntil }
  if (id === 'start') return handleStart(request, starting)
  if (!ID.test(id)) return json({ errorMessage: 'No such campaign' }, 404)
  if (method === 'PUT') {
    const answer = await save(request, starting, id)
    if (answer.ok) await named(id)
    return answer
  }
  if (method === 'DELETE') {
    // Before the campaign is marked gone, which a device takes as done and never sends again.
    const kithCampaign = await closeCampaignTable(sql, rooms, me.accountId, id)
    // Now, as the table that says which it was is gone: a try after a failed write finds none.
    const told = tellKithGone(kith, sql, me, kithCampaign)
    if (waitUntil) waitUntil(told)
    await sql.run(
      `insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, '', ?, ?)
       on conflict (account_id, id) do update set body = '', updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at`,
      me.accountId,
      id,
      now,
      now
    )
    if (!waitUntil) await told
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  return null
}

async function list(sql: Sql, accountId: string): Promise<Response> {
  const rows = await sql.all<Row>(
    'select id, body, updated_at, deleted_at from campaigns where account_id = ? order by updated_at desc',
    accountId
  )
  const answer: CampaignsAnswer = { campaigns: [], deleted: [] }
  for (const row of rows) {
    if (row.deleted_at !== null) answer.deleted.push(row.id)
    else answer.campaigns.push(JSON.parse(row.body))
  }
  return json(answer)
}

async function save(
  request: Request,
  starting: Parameters<typeof mayKeepNew>[0],
  id: string
): Promise<Response> {
  const { sql } = starting
  const { accountId } = starting.me
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    return json({ errorMessage: 'That campaign is too large to save' }, 413)
  let body: Saved
  try {
    body = JSON.parse(text) as Saved
  } catch {
    return json({ errorMessage: 'Not a campaign' }, 400)
  }
  if (
    body === null ||
    typeof body !== 'object' ||
    body.id !== id ||
    body.version !== 1 ||
    typeof body.updatedAt !== 'number'
  )
    return json({ errorMessage: 'Not a campaign' }, 400)

  const existing = await sql.first<Row>(
    'select id, body, updated_at, deleted_at from campaigns where account_id = ? and id = ?',
    accountId,
    id
  )
  // Deleted on another device: it stays deleted, and this device is told so.
  if (existing?.deleted_at != null) return json({ errorMessage: 'Deleted' }, 410)
  const on = savedOn(request)
  if (existing && on !== null) {
    const saved = await saveOn(sql, 'campaigns', { accountId, id, on }, body)
    if ('answer' in saved) return saved.answer
    return json(saved.kept)
  }
  // The saved one is newer: it is kept, and answered, so the caller takes it.
  if (existing && existing.updated_at > body.updatedAt) return json(JSON.parse(existing.body))
  if (!existing) {
    const count = await sql.first<{ n: number }>(
      'select count(*) as n from campaigns where account_id = ? and deleted_at is null',
      accountId
    )
    if ((count?.n ?? 0) >= MAX_CAMPAIGNS) return json({ errorMessage: START_REFUSALS.full }, 409)
    const refusal = await mayKeepNew(starting, body.createdAt)
    if (refusal !== null) return refusal
  }
  await sql.run(
    `insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)
     on conflict (account_id, id) do update set body = excluded.body, updated_at = excluded.updated_at
       where campaigns.deleted_at is null and campaigns.updated_at <= excluded.updated_at`,
    accountId,
    id,
    text,
    body.updatedAt
  )
  // Deleted, or saved newer, while Kith was asked: that stands.
  const saved = await sql.first<{ body: string }>(
    'select body from campaigns where account_id = ? and id = ? and deleted_at is null',
    accountId,
    id
  )
  if (saved === null) return json({ errorMessage: 'Deleted' }, 410)
  return json(JSON.parse(saved.body))
}
