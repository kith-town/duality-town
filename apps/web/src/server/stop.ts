/**
 * The stop sign at a live table (docs/adr/006-kith-managed-tables.md): anybody
 * at the table, any time, no reason asked.
 *
 *   - `POST /api/tables/<id>/stop/` → `{ stop }`: up on every open screen (the
 *     room), and told in Discord.
 *   - `DELETE /api/tables/<id>/stop/?at=<when it went up>` → taken down, by whoever pressed it or the GM.
 *
 * A table on Kith.town is told there, which runs the alert for every site: it
 * posts in the table's Discord without the presser's name and tells whoever
 * runs the table who it was. This site's own bot posts only where Kith.town
 * won't: the table isn't on it, it can't be reached, it has no channel for the
 * table, or it took this for a press it already had. Where it says it may have
 * posted (`unconfirmed`), or has a channel and keeps trying, the bot stays
 * quiet. Where it doesn't answer in time the bot posts all the same: should
 * both arrive, a table told twice is better than one not told.
 *
 * The table never learns who pressed it. The GM does: from Kith.town, and from
 * this site's own screen (`StopNow.by`).
 */

import type { RelayBinding } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import { type KithBinding, managedTable } from 'kithtown/client'
import { KithRefusal, pressKithStop, siteGateway } from 'kithtown/kith/worker'
import type { StopPressed } from '../table/protocol'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { momentsChannel } from './table/moments'
import type { StopAnswered, StopRaised, StopTold } from './table/pause'
import type { TableRoomStub } from './tables'

/** Nothing worked: not one screen, nor Discord. */
export const STOP_FAILED =
  'The stop sign didn’t go through. Please tell the table yourself, out loud or in Discord'

type StopRow = { id: string; kith_campaign_id: string | null }
type Told = Omit<StopPressed, 'at'>
const NOT_TOLD: Told = { posted: false, unconfirmed: false, trying: false }

const failed =
  (what: string) =>
  (error: unknown): null => {
    console.error(`[stop] ${what}`, error)
    return null
  }

/** This site's own bot, to the channel bound to the campaign: posted, surely not, or it can't tell. */
async function postByBot(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string
): Promise<'sent' | 'unsure' | 'no'> {
  const channelId = await momentsChannel(sql, tableId)
  if (channelId === null || bot === undefined) return 'no'
  const answer = await relayClient(bot).stop({ channelId })
  if (answer.ok) return 'sent'
  console.error(`[stop] post to ${channelId} failed: ${answer.message}`)
  // Cut off on its way, or Discord's own trouble: it may have gone up. A bot that gave no answer
  // of its own (an older one, while a release goes out) knows no stop sign, so it posted nothing.
  if ((answer.status ?? 0) >= 500) return 'unsure'
  return /may still arrive|could not be reached/.test(answer.message) ? 'unsure' : 'no'
}

/** The press told in Discord, by Kith.town or else by this site's bot. Never throws. */
async function tell(
  sql: Sql,
  me: Identity,
  row: StopRow,
  room: TableRoomStub,
  raised: StopRaised | null,
  kith: KithBinding | undefined,
  bot: RelayBinding | undefined
): Promise<Told> {
  const on = row.kith_campaign_id
  let elsewhere = false
  if (on !== null) {
    let refused = false
    const press = await pressKithStop(kith, me.discordId, on).catch(error => {
      refused = kith === undefined || (error instanceof KithRefusal && error.status < 500)
      return failed('Kith.town did not take it')(error)
    })
    // Kith.town takes two presses by one person close together for one, so a
    // new pause it answers with an earlier press was not told to anybody.
    // Cut off on its way, it may have been taken all the same; refused, it surely wasn't.
    const answered = refused
      ? 'this'
      : await note(room, raised, { kith: { id: press?.id ?? null } })
    if (press !== null && answered === 'unsure') elsewhere = press.posted || press.unconfirmed
    if (press !== null && answered === 'this') {
      const home = await kithHasChannel(kith, me, on)
      // With no channel for this table, Kith.town posts in its group's instead:
      // one bound here is the table's own, and still hears of it below.
      const here = home || (await momentsChannel(sql, row.id).catch(() => null)) === null
      const { posted, unconfirmed } = press
      const trying = home && !posted && !unconfirmed && !press.postGaveUp
      if (here && (posted || unconfirmed || trying)) {
        const byKith = posted ? 'sent' : 'unsure'
        await note(room, raised, trying ? { byBot: 'no' } : { byBot: 'no', byKith })
        // Told already, of somebody's press before this one.
        if (raised?.post === 'sent') return { ...NOT_TOLD, posted: true }
        return { posted, unconfirmed, trying }
      }
      elsewhere = posted || unconfirmed
    }
  }
  // Told somewhere else, or maybe of an earlier pause: this table isn't known to have it.
  const nowhere: Told = { ...NOT_TOLD, unconfirmed: elsewhere }
  // A room that never answered can't count presses, and the table must still hear.
  let post = raised?.post ?? 'go'
  if (post === 'go') {
    const byBot = (await postByBot(sql, bot, row.id).catch(failed('the bot did not post'))) ?? 'no'
    await note(room, raised, { byBot })
    post = byBot === 'no' ? 'wait' : byBot
  }
  if (post === 'sent') return { ...NOT_TOLD, posted: true }
  return post === 'unsure' ? { ...NOT_TOLD, unconfirmed: true } : nowhere
}

/**
 * Tells the room where a press went (`TableLogic.stopTold`): the bot's part
 * only of a press given its turn. Says which pause Kith.town's answer was for.
 */
async function note(
  room: TableRoomStub,
  raised: StopRaised | null,
  { byBot, byKith, kith }: Omit<StopTold, 'pause'>
): Promise<StopAnswered> {
  if (raised === null || raised.at === null) return 'this'
  const told: StopTold = { pause: raised.at }
  if (kith) told.kith = kith
  if (byKith) told.byKith = byKith
  if (byBot && raised.post === 'go') told.byBot = byBot
  const answered = (await room
    .stopTold(told)
    .catch(failed('the room did not note it'))) as StopAnswered | null
  return answered ?? 'this'
}

/** Whether Kith.town has a channel for this table, whose press it took: yes, unless it says no. */
async function kithHasChannel(
  kith: KithBinding | undefined,
  me: Identity,
  campaignId: string
): Promise<boolean> {
  if (kith === undefined) return false
  const table = await managedTable(siteGateway(kith, me.discordId), campaignId).catch(() => null)
  if (table === null || table.channel != null) return true
  // Somebody Kith.town doesn't count at the table isn't shown its channel either way.
  return !table.member && !table.runs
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
  wake: () => Promise<unknown> = async () => {}
): Promise<Response | null> {
  if (!rights.isGm && !rights.seated) return json({ errorMessage: 'No such table' }, 404)
  if (request.method === 'DELETE') {
    if (!(await room.liftStop(me.accountId, Number(new URL(request.url).searchParams.get('at')))))
      return json({ errorMessage: 'Only whoever pressed it, or the GM, can take it down' }, 403)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }
  if (request.method !== 'POST') return null
  const name = (me.name ?? '').trim() || 'Someone'
  const pressing = (async () => {
    await wake().catch(failed('waking the room'))
    // The screens first: they need neither Kith.town nor Discord.
    const raised = (await room
      .stop({ accountId: me.accountId, name })
      .catch(failed('the room did not take it'))) as StopRaised | null
    return { raised, told: await tell(sql, me, row, room, raised, kith, bot) }
  })()
  // Finished even if whoever pressed it closes the page now.
  waitUntil?.(pressing)
  const { raised, told } = await pressing
  const stop: StopPressed = {
    at: raised?.at ?? null,
    posted: told.posted,
    unconfirmed: told.unconfirmed,
    trying: told.trying
  }
  if (stop.at === null && !stop.posted && !stop.unconfirmed && !told.trying)
    return json({ errorMessage: STOP_FAILED }, 503)
  return json({ stop })
}
