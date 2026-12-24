/**
 * What a live table posts to Discord (`discord_channels`). A campaign may have two channels: its
 * GM's own (`/duality bind`), where the players' dice rolls go and nowhere else, and the one
 * Kith.town gives it (`kith_table`), for schedules and news. The table's moments (a session
 * started, a countdown triggered, a player sat down) go to Kith.town's, or with none to the GM's
 * own.
 *
 * They go through the bot's relay over the `BOT`
 * service binding (`kithtown/bot/relay`, the bot's `Relay` entrypoint), which
 * sets them in the bot's own design, one quiet line each.
 *
 * The table has already seen each moment by then, so posting is best effort:
 * with no channel bound nothing posts, and with no `BOT` binding or a refusal
 * the log says why.
 */

import type { RelayBinding, RelayPostResult } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import { POST_ROLL_PATH, type PostRollRequest, type RollSaid } from '../../table/protocol'
import type { Sql } from '../db'

/** What posting needs from the Worker's environment. */
export type MomentsEnv = { SHARED?: D1Database; BOT?: RelayBinding }

/** Where the table's news goes: Kith.town's channel, then those its GM bound, the latest first. */
export async function newsChannels(sql: Sql, tableId: string): Promise<string[]> {
  const rows = await sql.all<{ channel_id: string }>(
    `select d.channel_id from live_tables t
       join discord_channels d on d.account_id = t.owner_id and d.campaign_id = t.campaign_id
     where t.id = ? order by d.kith_table is null, d.created_at desc`,
    tableId
  )
  return rows.map(r => r.channel_id)
}

/**
 * Posts to the first of these channels that lets this site's bot in: Kith.town's own bot may be the
 * only one its channel has. Null with no channel; else the last answer, and where it came from.
 */
export async function postToFirst(
  channels: readonly string[],
  post: (channelId: string) => Promise<RelayPostResult>
): Promise<{ channelId: string; answer: RelayPostResult } | null> {
  let last: { channelId: string; answer: RelayPostResult } | null = null
  for (const channelId of channels) {
    last = { channelId, answer: await post(channelId) }
    const { answer } = last
    if (answer.ok || (answer.status !== 403 && answer.status !== 404)) return last
  }
  return last
}

/** The channel its GM bound for the campaign's rolls, the latest if more than one: never Kith.town's. */
export async function rollsChannel(sql: Sql, tableId: string): Promise<string | null> {
  const row = await sql.first<{ channel_id: string }>(
    `select d.channel_id from live_tables t
       join discord_channels d on d.account_id = t.owner_id and d.campaign_id = t.campaign_id
     where t.id = ? and d.kith_table is null order by d.created_at desc limit 1`,
    tableId
  )
  return row?.channel_id ?? null
}

/** How long Discord is given after it says the channel hears too much at once. */
const AGAIN_MS = 3000

/** A roll a player made on their sheet, as its own card: best effort, as a moment is. */
export async function postRoll(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string,
  roll: RollSaid,
  againMs = AGAIN_MS
): Promise<void> {
  try {
    const channelId = await rollsChannel(sql, tableId)
    if (channelId === null) return
    const request: PostRollRequest = { channelId, roll }
    const post = () => relayClient(bot).post(POST_ROLL_PATH, request)
    let answer = await post()
    if (!answer.ok && answer.status === 429) {
      await new Promise(done => setTimeout(done, againMs))
      answer = await post()
    }
    if (!answer.ok) console.warn(`[rolls] post to ${channelId} failed: ${answer.message}`)
  } catch (error) {
    console.warn('[rolls] could not post', error)
  }
}

export async function postMoments(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string,
  lines: readonly string[]
): Promise<void> {
  try {
    const said = await postToFirst(await newsChannels(sql, tableId), channelId =>
      relayClient(bot).events({ channelId, lines })
    )
    if (said && !said.answer.ok)
      console.warn(`[moments] post to ${said.channelId} failed: ${said.answer.message}`)
  } catch (error) {
    console.warn('[moments] could not post', error)
  }
}
