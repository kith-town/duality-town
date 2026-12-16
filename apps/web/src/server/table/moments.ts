/**
 * A live table's moments, posted to its campaign's bound Discord channel
 * (`/duality bind`, `discord_channels`): a session started, a countdown
 * triggered, a player sat down. They go through the bot's relay over the `BOT`
 * service binding (`kithtown/bot/relay`, the bot's `Relay` entrypoint), which
 * sets them in the bot's own design, one quiet line each.
 *
 * The table has already seen each moment by then, so posting is best effort:
 * with no channel bound nothing posts, and with no `BOT` binding or a refusal
 * the log says why.
 */

import type { RelayBinding } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import type { Sql } from '../db'

/** What posting needs from the Worker's environment. */
export type MomentsEnv = { SHARED?: D1Database; BOT?: RelayBinding }

/** The channel bound to the table's campaign by its GM, the latest bind if more than one. */
export async function momentsChannel(sql: Sql, tableId: string): Promise<string | null> {
  const row = await sql.first<{ channel_id: string }>(
    `select d.channel_id from live_tables t
       join discord_channels d on d.account_id = t.owner_id and d.campaign_id = t.campaign_id
     where t.id = ? order by d.created_at desc limit 1`,
    tableId,
  )
  return row?.channel_id ?? null
}

export async function postMoments(
  sql: Sql,
  bot: RelayBinding | undefined,
  tableId: string,
  lines: readonly string[],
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
