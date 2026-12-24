/**
 * The stop sign at a live table (docs/adr/006-kith-managed-tables.md): anybody
 * at the table, any time, no reason asked.
 *
 *   - `POST /api/tables/<id>/stop/` → `{ stop }`: up on every open screen (the
 *     room), and told in Discord.
 *   - `DELETE /api/tables/<id>/stop/?at=<when it went up>` → taken down, by whoever pressed it or the GM.
 *
 * The Discord bot's `/duality x-card` is the same press and lift (`./stopByBot.ts`).
 *
 * Kith.town runs the stop sign for every site (`kithtown/kith/worker`): a
 * campaign on it is told there of each press and lift, and tells the campaign's
 * other site. It posts in the campaign's Discord, never saying who, and tells the
 * GM who it was. The room keeps a copy, so the pause is on every screen here at
 * once, and still works while Kith.town is away; what is done on Kith.town, or on
 * another site, comes back through `KithSite.stopped` ({@link stopped}). This
 * site's own bot posts only where Kith.town doesn't answer, or has no channel for
 * the campaign.
 */

import type { RelayBinding } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import {
  KITH_CAMPAIGN_ID,
  pressKithStop,
  resumeKithStop,
  type StoppedAnswer,
  stoppedOf,
  tellStop
} from 'kithtown/kith/worker'
import type { StopPressed } from '../table/protocol'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { accountsHere } from './kithSite'
import { newsChannels, postToFirst } from './table/moments'
import type { StopRaised, StopTurn } from './table/pause'
import { type TableRoomStub, type TableRooms, wake } from './tables'

/** Nothing worked: not one screen, nor Discord. */
export const STOP_FAILED = 'The X Card didn’t go through. Please tell the table yourself, out loud'

type StopRow = { id: string; kith_campaign_id: string | null }

const failed =
  (what: string) =>
  (error: unknown): null => {
    console.error(`[stop] ${what}`, error)
    return null
  }

/** The bot's post for a pause, once ({@link StopTurn}): a room that never answered can't count them. */
async function post(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string,
  room: TableRoomStub,
  raised: StopRaised
): Promise<'sent' | 'unsure' | 'no'> {
  if (raised === null) return postByBot(sql, bot, tableId)
  // A room that doesn't answer now holds back nothing: the screens may be out of reach too.
  const turn = (await room
    .stopTurn(raised.at)
    .catch(failed('the room gave no turn'))) as StopTurn | null
  if (turn !== null && turn !== 'go') return turn === 'wait' ? 'no' : turn
  const how = await postByBot(sql, bot, tableId).catch(failed('the bot did not post'))
  await room.stopPosted(raised.at, how ?? 'no').catch(failed('the room did not note it'))
  return how ?? 'no'
}

/** This site's own bot, to the channel bound to the campaign: posted, surely not, or it can't tell. */
async function postByBot(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string
): Promise<'sent' | 'unsure' | 'no'> {
  if (bot === undefined) return 'no'
  const said = await postToFirst(await newsChannels(sql, tableId), channelId =>
    relayClient(bot).stop({ channelId })
  )
  if (said === null) return 'no'
  const { channelId, answer } = said
  if (answer.ok) return 'sent'
  console.error(`[stop] post to ${channelId} failed: ${answer.message}`)
  // Cut off on its way, or Discord's own trouble: it may have gone up. A bot that gave no answer
  // of its own (an older one, while a release goes out) knows no stop sign, so it posted nothing.
  if ((answer.status ?? 0) >= 500) return 'unsure'
  return /may still arrive|could not be reached/.test(answer.message) ? 'unsure' : 'no'
}

/** Whoever presses it or takes it down, as this site and Kith.town each know them. */
type StopPerson = Pick<Identity, 'accountId' | 'discordId' | 'name'>

/** What a press or a lift goes through: the table's room, Kith.town, and this site's own bot. */
export type StopReach = {
  sql: Sql
  room: TableRoomStub
  kith?: KithBinding | undefined
  bot?: RelayBinding | undefined
  /** Opens a room whose data was put away. */
  open?: () => Promise<unknown>
}

/** Take down the pause that went up at `at`: false where it isn't theirs to. `telling` is Kith.town hearing of it. */
export async function liftAt(
  { room, kith }: StopReach,
  me: StopPerson,
  row: StopRow,
  at: number
): Promise<{ lifted: boolean; telling?: Promise<unknown> }> {
  const ids = (await room.liftStop(me.accountId, at)) as readonly string[] | null
  if (ids === null) return { lifted: false }
  if (ids.length === 0 || row.kith_campaign_id === null) return { lifted: true }
  // Not taken there now, Kith.town finds it out as it next tells this site (`stopped`).
  const telling = resumeKithStop(kith, me.discordId, row.kith_campaign_id, ids).catch(
    failed('Kith.town did not take it down')
  )
  return { lifted: true, telling }
}

/** Press it, for somebody at the table: what it came to, or null where nothing worked. */
export async function pressAt(
  { sql, room, kith, bot, open = async () => {} }: StopReach,
  me: StopPerson,
  row: StopRow,
  /** Told once the screens show it, before anybody else is. */
  up: (at: number) => void = () => {}
): Promise<StopPressed | null> {
  const name = (me.name ?? '').trim() || 'Someone'
  await open().catch(failed('waking the room'))
  // The screens first: they need neither Kith.town nor Discord.
  const raised = (await room
    .stop({ accountId: me.accountId, name })
    .catch(failed('the room did not take it'))) as StopRaised | null
  if (raised) up(raised.at)
  const on = row.kith_campaign_id
  let byBot = false
  const { kithId, ...told } = await tellStop({
    press: on === null ? null : () => pressKithStop(kith, me.discordId, on, raised?.id),
    post: () => {
      byBot = true
      return post(sql, bot, row.id, room, raised)
    }
  })
  if (raised && kithId !== null)
    await room.stopTaken(raised.id, kithId).catch(failed('the room did not note it'))
  if (raised && !byBot && (told.posted || told.unconfirmed))
    await room
      .stopTold(raised.at, told.posted ? 'sent' : 'unsure')
      .catch(failed('the room did not note it'))
  const stop: StopPressed = { at: raised?.at ?? null, ...told }
  return stop.at === null && !stop.posted && !stop.unconfirmed && !stop.trying ? null : stop
}

export async function handleStop(
  request: Request,
  sql: Sql,
  me: Identity,
  row: StopRow,
  room: TableRoomStub,
  rights: { isGm: boolean; seated: boolean },
  kith?: KithBinding,
  bot?: RelayBinding,
  waitUntil?: (work: Promise<unknown>) => void,
  /** Opens a room whose data was put away. */
  open: () => Promise<unknown> = async () => {}
): Promise<Response | null> {
  if (!rights.isGm && !rights.seated) return json({ errorMessage: 'No such table' }, 404)
  const reach: StopReach = { sql, room, kith, bot, open }
  if (request.method === 'DELETE') {
    const at = Number(new URL(request.url).searchParams.get('at'))
    const { lifted, telling } = await liftAt(reach, me, row, at)
    if (!lifted)
      return json({ errorMessage: 'Only whoever pressed it, or the GM, can take it down' }, 403)
    if (telling && waitUntil) waitUntil(telling)
    else await telling
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  if (request.method !== 'POST') return null
  const pressing = pressAt(reach, me, row)
  // Finished even if whoever pressed it closes the page now.
  waitUntil?.(pressing)
  const stop = await pressing
  return stop === null ? json({ errorMessage: STOP_FAILED }, 503) : json({ stop })
}

/** The live tables here linked to a Kith.town campaign, but for those whose campaign was deleted. */
const linkedTables = (sql: Sql, kithCampaignId: string): Promise<{ id: string }[]> =>
  sql.all<{ id: string }>(
    `select t.id from live_tables t where t.kith_campaign_id = ? and not exists (
       select 1 from campaigns c where c.account_id = t.owner_id and c.id = t.campaign_id
         and c.deleted_at is not null)`,
    kithCampaignId
  )

/** Whether a Kith.town campaign is played here (`KithSite.linked`). */
export async function linked(sql: Sql, raw: unknown): Promise<boolean> {
  const { kithCampaignId } = (raw ?? {}) as { kithCampaignId?: unknown }
  if (typeof kithCampaignId !== 'string' || !KITH_CAMPAIGN_ID.test(kithCampaignId)) return false
  return (await linkedTables(sql, kithCampaignId)).length > 0
}

/**
 * Kith.town's word on a campaign's stop sign (`KithSite.stopped`): up or down on
 * every screen here as it is there. Answers with what came down here that
 * Kith.town still has up.
 */
export async function stopped(sql: Sql, rooms: TableRooms, raw: unknown): Promise<StoppedAnswer> {
  const told = stoppedOf(raw)
  if (told === null) throw new Error('not a stop sign')
  const tables = await linkedTables(sql, told.kithCampaignId)
  const up = await Promise.all(
    told.up.map(async ({ id, name, names, gm }) => ({
      id,
      name,
      accounts: await accountsHere(sql, names),
      gms: await accountsHere(sql, gm)
    }))
  )
  const lifted = await Promise.all(
    tables.map(async ({ id }) => {
      if (up.length > 0) await wake(sql, id, rooms)
      return (await rooms(id).hearStop({ rev: told.rev, up })) as string[]
    })
  )
  return { ok: true, lifted: [...new Set(lifted.flat())] }
}
