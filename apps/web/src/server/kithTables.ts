/**
 * This site's own half of keeping campaigns on Kith.town (docs/adr/006-kith-managed-tables.md):
 * its live tables, their rooms and their Discord channels. Everything else is the kit's, the same
 * on every game site (`kithCampaigns` of `kithtown/kith/worker`): starting one, linking it, taking
 * Kith.town's copies, changing it, hiding it, letting it go. A campaign's key is its live table's
 * id; Kith.town knows it by its campaign's (`campaign_id`), as its address does.
 */

import type { KithBinding } from 'kithtown/client'
import { type CampaignSite, type KithCampaigns, kithCampaigns } from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import { newId } from '../lib/newId'
import { SITE_ORIGIN } from '../lib/site'
import { MAX_NAME } from '../table/protocol'
import { KITH_PEOPLE } from './auth/index'
import type { Sql } from './db'
import { type Played, shownOf } from './kithCharacter'
import { kept } from './kithName'
import { campaignBody, MAX_CAMPAIGNS, MAX_TABLES, randomToken, tableId } from './newTable'
import { MAX_SEATS, type TableRooms, wake } from './tables'

export type KithDeps = { sql: Sql; rooms: TableRooms; kith: KithBinding | undefined }

/** Where a player downloads or deletes their account here (`pages/account.astro`). */
export const ACCOUNT_PAGE: string = `${SITE_ORIGIN}/account/`

/** SQL: the campaign of live table `t` is not deleted. One kept only on its GM's device has no row. */
const THERE = `not exists (select 1 from campaigns c where c.account_id = t.owner_id
  and c.id = t.campaign_id and c.deleted_at is not null)`

/** The campaigns here, as Kith.town keeps them. */
export const kithOf = (deps: KithDeps): KithCampaigns => kithCampaigns(tablesOnKith(deps))

export function tablesOnKith({ sql, rooms, kith }: KithDeps): CampaignSite {
  return {
    sql,
    naming: KITH_PEOPLE,
    kith,
    takes: MAX_SEATS,
    nameMax: MAX_NAME,
    newId,
    url: campaignId => `${SITE_ORIGIN}/campaigns/g/${campaignId}/`,

    async read(id) {
      const table = await sql.first<{ campaign_id: string; name: string; owner_id: string }>(
        `select t.campaign_id, t.name, t.owner_id from live_tables t where t.id = ? and ${THERE}`,
        id
      )
      if (table === null) return null
      const seats = await sql.all<{ id: string }>(
        'select account_id as id from table_seats where table_id = ? order by joined_at, account_id',
        id
      )
      return {
        siteCampaignId: table.campaign_id,
        name: table.name,
        gm: table.owner_id,
        players: seats.map(seat => seat.id)
      }
    },
    async find(campaignId, gms) {
      const table = await sql.first<{ id: string }>(
        `select t.id from live_tables t where t.campaign_id = ? and ${THERE}
         order by t.owner_id in (select value from json_each(?)) desc, t.created_at, t.id limit 1`,
        campaignId,
        JSON.stringify(gms)
      )
      return table?.id ?? null
    },
    async full(accountId) {
      const has = await sql.first<{ campaigns: number; tables: number }>(
        `select (select count(*) from campaigns where account_id = ?1 and deleted_at is null) as campaigns,
           (select count(*) from live_tables where owner_id = ?1) as tables`,
        accountId
      )
      return (has?.campaigns ?? 0) >= MAX_CAMPAIGNS || (has?.tables ?? 0) >= MAX_TABLES
        ? `An account holds ${MAX_CAMPAIGNS} campaigns at most`
        : null
    },
    async make({ siteCampaignId, name, gm }) {
      const now = Date.now()
      await sql.run(
        `insert into campaigns (account_id, id, body, updated_at, deleted_at)
         values (?, ?, ?, ?, null) on conflict do nothing`,
        gm.accountId,
        siteCampaignId,
        campaignBody(siteCampaignId, name, now),
        now
      )
      // Only for a campaign not deleted since; its table is one, however often this is asked.
      await sql.run(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
         select ?1, ?2, ?3, ?4, ?5, ?6, ?7 where exists (select 1 from campaigns
           where account_id = ?2 and id = ?3 and deleted_at is null) on conflict do nothing`,
        tableId(),
        gm.accountId,
        siteCampaignId,
        randomToken(18),
        name,
        gm.name,
        now
      )
      const table = await sql.first<{ id: string }>(
        `select t.id from live_tables t where t.owner_id = ? and t.campaign_id = ? and ${THERE}`,
        gm.accountId,
        siteCampaignId
      )
      if (table === null) return null
      // The room opens as a table set up in the database alone does; one open already is left be.
      await wake(sql, table.id, rooms)
      return table.id
    },

    async keep(id, { siteCampaignId, number, name, gm, players, goes, newest }) {
      const now = Date.now()
      const latest = newest.values
      const table = await sql.first<{ owner_id: string }>(
        'select owner_id from live_tables where id = ?',
        id
      )
      if (table !== null && table.owner_id !== gm.accountId)
        await handTable(sql, {
          id,
          from: table.owner_id,
          to: gm.accountId,
          gmName: gm.name,
          name,
          now,
          newest
        })
      await sql.run(
        `update live_tables set name = ? where id = ? and name <> ? and ${newest.sql}`,
        name,
        id,
        name,
        ...latest
      )
      // Newer than the copy it changes, as a device's own save is, so every device takes it.
      const renamed = await sql.first(
        `update campaigns set updated_at = max(updated_at + 1, ?),
           body = json_set(body, '$.name', ?, '$.updatedAt', max(updated_at + 1, ?))
         where account_id = ? and id = ? and deleted_at is null and json_valid(body)
           and json_extract(body, '$.name') is not ? and ${newest.sql} returning id`,
        now,
        name,
        now,
        gm.accountId,
        siteCampaignId,
        name,
        ...latest
      )
      for (const { accountId } of players)
        await sql.run(
          `insert into table_seats (table_id, account_id, joined_at) select ?, ?, ?
           where ${newest.sql} on conflict do nothing`,
          id,
          accountId,
          now,
          ...latest
        )
      for (const { accountId } of goes)
        await sql.run(
          `delete from table_seats where table_id = ? and account_id = ? and ${newest.sql}`,
          id,
          accountId,
          ...latest
        )
      await wake(sql, id, rooms)
      const shown = await sql.first<{ name: string }>(
        'select gm_name as name from live_tables where id = ?',
        id
      )
      await rooms(id).keep({ number, name, gm: { ...gm, name: shown?.name ?? gm.name }, players })
      return renamed !== null
    },
    async handOver(id, to) {
      const table = await sql.first<{ owner_id: string; name: string }>(
        'select owner_id, name from live_tables where id = ?',
        id
      )
      if (table === null) return
      const { owner_id: from, name } = table
      const now = Date.now()
      // Their seat first, so they are never left out of it; gone again if it stays theirs to run.
      await sql.run(
        `insert into table_seats (table_id, account_id, joined_at) values (?, ?, ?)
         on conflict do nothing`,
        id,
        from,
        now
      )
      const handed = await handTable(sql, {
        id,
        from,
        to: to.accountId,
        gmName: to.name,
        name,
        now
      }).catch((error: unknown) => ({ error }))
      const runs = await sql.first<{ owner: string }>(
        'select owner_id as owner from live_tables where id = ?',
        id
      )
      if (runs?.owner !== to.accountId) {
        await sql.run(
          `delete from table_seats where table_id = ?1 and account_id = ?2
             and exists (select 1 from live_tables where id = ?1 and owner_id = ?2)`,
          id,
          from
        )
        throw handed?.error ?? new Error('it changed hands meanwhile')
      }
      // It is theirs now. A room that doesn't hear so follows as it is next opened.
      await wake(sql, id, rooms).catch(error =>
        reportError('tables: telling a room its new GM failed', error)
      )
    },
    newInvite: id => sql.run('update live_tables set invite = ? where id = ?', randomToken(18), id),
    hide: async id => void (await rooms(id).sendAway()),
    letGo: async id => void (await rooms(id).letGo()),

    async characters(id) {
      await wake(sql, id, rooms)
      const seats = await sql.all<{ id: string }>(
        'select account_id as id from table_seats where table_id = ? order by joined_at, account_id',
        id
      )
      const played = (await rooms(id).played(seats.map(seat => seat.id))) as
        | (Played | null)[]
        | null
      if (played === null) throw new Error('its room is not open')
      const shown = await Promise.all(
        seats.map(async ({ id: accountId }, n) => {
          const character = played[n]
          const is = character ? await shownOf(sql, accountId, character) : null
          return is === null ? [] : [{ accountId, ...is }]
        })
      )
      return shown.flat()
    },

    channels: {
      async holder(channelId) {
        // A campaign that is deleted or hidden gives its channel up.
        const row = await sql.first<{ id: string }>(
          `select coalesce(t.id, 'other') as id from discord_channels d
             left join live_tables t on t.owner_id = d.account_id and t.campaign_id = d.campaign_id
           where d.channel_id = ? and not (${GIVES_UP})`,
          channelId
        )
        return row?.id ?? null
      },
      async ofKith(id) {
        const row = await sql.first<{ id: string }>(
          'select channel_id as id from discord_channels where kith_table = ?',
          id
        )
        return row?.id ?? null
      },
      async bind(id, { channelId, guildId }) {
        const bound = await sql.first(
          `insert into discord_channels
             (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
           select ?1, ?2, t.owner_id, t.campaign_id, ?3, t.id from live_tables t where t.id = ?4
           on conflict (channel_id) do update set guild_id = excluded.guild_id,
             account_id = excluded.account_id, campaign_id = excluded.campaign_id,
             created_at = excluded.created_at, kith_table = excluded.kith_table
           where exists (select 1 from discord_channels d left join live_tables t
             on t.owner_id = d.account_id and t.campaign_id = d.campaign_id
             where d.channel_id = ?1 and (${GIVES_UP}))
           returning channel_id`,
          channelId,
          guildId,
          Date.now(),
          id
        )
        return bound !== null
      },
      unbind: (id, channelId) =>
        sql.run(
          'delete from discord_channels where kith_table = ? and channel_id = ?',
          id,
          channelId
        )
    }
  }
}

/** SQL: whoever has channel `d` (its table `t`, if it has one) is deleted, or hidden with Kith.town's. */
const GIVES_UP = `exists (select 1 from campaigns c where c.account_id = d.account_id
    and c.id = d.campaign_id and c.deleted_at is not null)
  or (t.id is not null and exists (select 1 from kith_campaigns kc join kith_away ka
    on ka.kith_campaign_id = kc.kith_campaign_id where kc.id = t.id))`

/**
 * Table `id` is `to`'s to run, with all that is kept of its campaign under `from`
 * (`live_tables_handed_on`). `newest`: only while the newest copy is the one being written.
 */
export async function handTable(
  sql: Sql,
  a: {
    id: string
    from: string
    to: string
    gmName: string
    name: string
    now: number
    newest?: { sql: string; values: readonly (string | number | null)[] }
  }
): Promise<void> {
  const table = await sql.first<{ campaign_id: string }>(
    'select campaign_id from live_tables where id = ? and owner_id = ?',
    a.id,
    a.from
  )
  if (table === null) return
  const campaignId = table.campaign_id
  const { sql: when, values } = a.newest ?? { sql: 'true', values: [] }
  // Kept only on the old GM's device, there is nothing to hand on: theirs starts empty.
  await sql.run(
    `insert into campaigns (account_id, id, body, updated_at, deleted_at)
     select ?, ?, ?, ?, null where ${when} and not exists (select 1 from campaigns
       where account_id = ? and id = ? and deleted_at is null)
     on conflict (account_id, id) do update set body = excluded.body,
       updated_at = excluded.updated_at, deleted_at = null where campaigns.deleted_at is not null`,
    a.to,
    campaignId,
    campaignBody(campaignId, kept(a.name), a.now),
    a.now,
    ...values,
    a.from,
    campaignId
  )
  await sql.run(
    `update live_tables set owner_id = ?, gm_name = ? where id = ? and owner_id = ? and ${when}`,
    a.to,
    a.gmName,
    a.id,
    a.from,
    ...values
  )
}

/** Just named here: its GM may still be typing, and the address Kith makes keeps the name. */
export const NAMING_MS = 10_000

/** Link table `id`, once a first name has been left alone a while. */
export async function linkNamed(deps: KithDeps, id: string, wait: number): Promise<void> {
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
  await kithOf(deps).link(id)
}
