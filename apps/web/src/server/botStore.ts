/**
 * The Discord bot's reads and writes, answered from the shared database: the
 * body of `BotGateway` (src/worker.ts), which the bot reaches over a service
 * binding (`discord-bot/store` says what it asks and why). The bot holds no
 * database of its own; the tables are this app's (`migrations/`).
 *
 * A write names the `updated_at` the bot read and lands only if the row still
 * has it, so it never undoes an edit made on the site meanwhile.
 */

import { feedback } from 'discord-bot/feedback'
import type { Account, Binding, BotFeedback, BotStore, Save, Saved } from 'discord-bot/store'
import type { RelayBinding } from 'kithtown/bot/relay'
import { accountById, accountIdOfAttached, type HandOffConfig } from 'kithtown/worker/auth'
import { type D1Like, d1Sql } from 'kithtown/worker/d1'
import { reportError } from 'kithtown/worker/errors'
import { HAND_OFF } from './auth'
import { stopByBot } from './stopByBot'
import type { TableRooms } from './tables'

type Row = { id: string; body: string; updated_at: number }
const saved = (r: Row): Saved => ({ id: r.id, body: r.body, updatedAt: r.updated_at })

/** How long Kith.town has to say whose a Discord is: Discord waits three seconds for the whole reply. */
const ASK_MS = 1500

function inTime<T>(asked: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, refuse) => {
    timer = setTimeout(() => refuse(new Error('Kith.town did not answer in time')), ASK_MS)
  })
  return Promise.race([asked, late]).finally(() => clearTimeout(timer))
}

export function botStore(
  db: D1Like,
  rooms?: TableRooms,
  /** The `KITH` binding, asked whose account a Discord is attached to there. */
  kith?: HandOffConfig['relay'],
  /** This site's own bot, for an X-Card Kith.town does not post. */
  bot?: RelayBinding,
  waitUntil?: (work: Promise<unknown>) => void
): BotStore {
  const sql = d1Sql(db)

  /** SQL: no table of this GM's campaign is hidden with its Kith.town campaign (`./kithAway.ts`). */
  const shows = (gm: string, campaign: string) =>
    `not exists (select 1 from live_tables t join kith_campaigns k on k.id = t.id
       join kith_away h on h.kith_campaign_id = k.kith_campaign_id
       where t.owner_id = ${gm} and t.campaign_id = ${campaign})`

  const live = async (table: 'characters' | 'campaigns', accountId: string) =>
    (
      await sql.all<Row>(
        `select id, body, updated_at from ${table} where account_id = ? and deleted_at is null
         ${table === 'campaigns' ? `and ${shows('campaigns.account_id', 'campaigns.id')}` : ''}
         order by updated_at desc`,
        accountId
      )
    ).map(saved)

  /** A write that lands only on the row as the bot read it; `returning` says whether it did. */
  const save = async (table: 'characters' | 'campaigns', s: Save) =>
    (await sql.first<{ id: string }>(
      `update ${table} set body = ?, updated_at = ? where account_id = ? and id = ? and deleted_at is null and updated_at = ? returning id`,
      s.body,
      s.updatedAt,
      s.accountId,
      s.id,
      s.ifAt
    )) !== null

  const fearIn = (body: string | undefined): number => {
    const { fear } = JSON.parse(body ?? '{}') as { fear?: unknown }
    return typeof fear === 'number' && Number.isInteger(fear) ? fear : 0
  }

  /** The campaign's live table hears how its Fear changed, so an open screen shows it and never saves over it. */
  const tellTable = async (s: Save, before: string) => {
    const change = fearIn(s.body) - fearIn(before)
    if (!rooms || change === 0) return
    const table = await sql.first<{ id: string }>(
      'select id from live_tables where owner_id = ? and campaign_id = ?',
      s.accountId,
      s.id
    )
    if (table) await rooms(table.id).addFear(change)
  }

  return {
    async account(discordId): Promise<Account | null> {
      const row = await sql.first<{ account_id: string; name: string | null }>(
        'select account_id, name from accounts where discord_id = ?',
        discordId
      )
      if (row) return { accountId: row.account_id, name: row.name }
      // Attached at Kith.town to an account they made by email or Google. While
      // Kith.town can't say, this throws and the bot asks them to try again.
      const attached = await inTime(
        accountIdOfAttached(sql, { ...HAND_OFF, relay: kith }, discordId)
      )
      const theirs = attached === null ? null : await accountById(sql, attached)
      return theirs && { accountId: theirs.accountId, name: theirs.name }
    },
    characters: accountId => live('characters', accountId),
    campaigns: accountId => live('campaigns', accountId),
    async campaign(accountId, id) {
      const row = await sql.first<Row>(
        'select id, body, updated_at from campaigns where account_id = ? and id = ? and deleted_at is null',
        accountId,
        id
      )
      return row ? saved(row) : null
    },
    saveCharacter: s => save('characters', s),
    async saveCampaign(s) {
      const before = await sql.first<{ body: string }>(
        'select body from campaigns where account_id = ? and id = ? and updated_at = ?',
        s.accountId,
        s.id,
        s.ifAt
      )
      if (!before || !(await save('campaigns', s))) return false
      // Saved either way: a table that can't be reached takes it when the GM next opens it.
      await tellTable(s, before.body).catch(error =>
        reportError('bot: telling the table its Fear failed', error)
      )
      return true
    },
    async binding(channelId): Promise<Binding | null> {
      // A database without the table yet reads as unbound.
      try {
        const row = await sql.first<{ account_id: string; campaign_id: string }>(
          `select account_id, campaign_id from discord_channels d
           where channel_id = ? and ${shows('d.account_id', 'd.campaign_id')}`,
          channelId
        )
        return row ? { channelId, accountId: row.account_id, campaignId: row.campaign_id } : null
      } catch {
        return null
      }
    },
    async bind(b) {
      try {
        await sql.run(
          `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
           values (?, ?, ?, ?, ?)
           on conflict (channel_id) do update set guild_id = excluded.guild_id,
             account_id = excluded.account_id, campaign_id = excluded.campaign_id,
             created_at = excluded.created_at, kith_table = null`,
          b.channelId,
          b.guildId,
          b.accountId,
          b.campaignId,
          Date.now()
        )
        await sql.run(
          'delete from channels_let_go where account_id = ? and campaign_id = ? and channel_id = ?',
          b.accountId,
          b.campaignId,
          b.channelId
        )
        return true
      } catch {
        return false
      }
    },
    async unbind(channelId) {
      // Kept first: Kith.town may still name it for this campaign (`bindKithChannel`).
      await sql.run(
        `insert or ignore into channels_let_go (account_id, campaign_id, channel_id)
         select account_id, campaign_id, channel_id from discord_channels where channel_id = ?`,
        channelId
      )
      await sql.run('delete from discord_channels where channel_id = ?', channelId)
    },
    ...stopByBot(sql, rooms, kith, bot, waitUntil),
    feedback: (note: BotFeedback) =>
      feedback.accept(db, {
        sender: note.sender,
        source: 'bot',
        kind: note.kind,
        text: note.text,
        page: null
      })
  }
}
