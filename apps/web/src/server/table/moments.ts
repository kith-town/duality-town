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

import type { RelayBinding } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import { POST_ROLL_PATH, type PostRollRequest, type RollSaid } from '../../table/protocol'
import type { Sql } from '../db'

/** What posting needs from the Worker's environment. */
export type MomentsEnv = { SHARED?: D1Database; BOT?: RelayBinding }

/** The channel the table's news goes to: Kith.town's, else the one its GM bound last. */
export async function momentsChannel(sql: Sql, tableId: string): Promise<string | null> {
  const row = await sql.first<{ channel_id: string }>(
    `select d.channel_id from live_tables t
       join discord_channels d on d.account_id = t.owner_id and d.campaign_id = t.campaign_id
     where t.id = ? order by d.kith_table is null, d.created_at desc limit 1`,
    tableId
  )
  return row?.channel_id ?? null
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

/** A roll a player made on their sheet, as its own card: best effort, as a moment is. */
export async function postRoll(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string,
  roll: RollSaid
): Promise<void> {
  try {
    const channelId = await rollsChannel(sql, tableId)
    if (channelId === null) return
    const request: PostRollRequest = { channelId, roll }
    const answer = await relayClient(bot).post(POST_ROLL_PATH, request)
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
    const channelId = await momentsChannel(sql, tableId)
    if (channelId === null) return
    const answer = await relayClient(bot).events({ channelId, lines })
    if (!answer.ok) console.warn(`[moments] post to ${channelId} failed: ${answer.message}`)
  } catch (error) {
    console.warn('[moments] could not post', error)
  }
}
