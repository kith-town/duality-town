/**
 * Kith.town's Discord channel for a campaign, bound here for its news
 * (`discord_channels.kith_table`). The channel a GM binds by hand, for the
 * campaign's rolls, is this site's own: nothing here sets or clears it.
 */

import type { CampaignCopy } from 'kithtown/client'
import type { Sql } from './db'
import { notAway } from './kithAway'

/**
 * Bind Kith's `channel` to this table's campaign, or clear Kith's binding when it has none.
 * Two campaigns Kith names one channel for share it: the one its GM opened last has it. One
 * let go here with `/duality unbind` (`channels_let_go`) stays let go, and one bound by hand
 * is left as it is, unless its campaign is deleted or hidden. The channel Kith named before
 * goes. Bound here already, it keeps its date, as the newest is where the table's posts go.
 *
 * `again`: nothing changed since, so it is taken from no other table, nor where its GM let
 * it go in any campaign. `number`: only while that copy is the newest one here.
 */
export async function bindKithChannel(
  sql: Sql,
  row: { id: string; owner_id: string; campaign_id: string },
  channel: CampaignCopy['channel'],
  { now = Date.now(), again = false, number = null as number | null } = {}
): Promise<void> {
  const latest = (n: number) =>
    `(?${n} is null or exists (select 1 from kith_copies k where k.table_id = ?${n + 1} and k.number = ?${n}))`
  if (channel === null) {
    await sql.run(
      `delete from discord_channels where kith_table = ?2 and ${latest(1)}`,
      number,
      row.id
    )
    return
  }
  const ours = `discord_channels.account_id = excluded.account_id
    and discord_channels.campaign_id = excluded.campaign_id`
  await sql.run(
    `insert into discord_channels
       (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
     select ?1, ?2, ?3, ?4, ?5, ?8 where ${latest(7)} and not exists (select 1 from channels_let_go
       where account_id = ?3 and (campaign_id = ?4 or ?6) and channel_id = ?1)
     on conflict (channel_id) do update set guild_id = excluded.guild_id,
       account_id = excluded.account_id, campaign_id = excluded.campaign_id,
       created_at = iif(${ours}, discord_channels.created_at, excluded.created_at),
       kith_table = iif(${ours}, discord_channels.kith_table, excluded.kith_table)
     where (not ?6 or discord_channels.kith_table = ?8)
       and (discord_channels.kith_table is not null
       or exists (select 1 from campaigns c where c.account_id = discord_channels.account_id
         and c.id = discord_channels.campaign_id and c.deleted_at is not null)
       or exists (select 1 from live_tables t where t.owner_id = discord_channels.account_id
         and t.campaign_id = discord_channels.campaign_id and not ${notAway('t')}))`,
    channel.channelId,
    channel.guildId,
    row.owner_id,
    row.campaign_id,
    now,
    again ? 1 : 0,
    number,
    row.id
  )
  // The one Kith named before, once the new one is settled; `again` keeps it until then.
  await sql.run(
    `delete from discord_channels where kith_table = ?3 and channel_id <> ?1 and ${latest(2)}
       and (not ?4 or exists (select 1 from discord_channels d
         where d.channel_id = ?1 and d.kith_table = ?3))`,
    channel.channelId,
    number,
    row.id,
    again ? 1 : 0
  )
}
