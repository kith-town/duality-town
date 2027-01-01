/**
 * This site's own half of keeping campaigns on Kith.town (docs/adr/006-kith-managed-tables.md):
 * its live tables, their rooms and their Discord channels. Everything else is the kit's, the same
 * on every game site (`kithCampaigns` of `kithtown/kith/worker`): starting one, linking it, taking
 * Kith.town's copies, changing it, hiding it, letting it go, and what each refuses with. One linked
 * to Kith.town changes there first, and here only by the copy it answers with, so while it can't be
 * reached nothing changes and whoever asked is told so (Jrvs, Dec 24). A campaign's key is its live table's
 * id; Kith.town knows it by its campaign's (`campaign_id`), as its address does.
 */

import type { KithBinding } from 'kithtown/client'
import {
  CampaignRefusal,
  type CampaignSite,
  type KithCampaigns,
  kithCampaigns,
  type WaitUntil
} from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import { newId } from '../lib/newId'
import { SITE_ORIGIN } from '../lib/site'
import { MAX_NAME } from '../table/protocol'
import { KITH_PEOPLE } from './auth/index'
import type { Sql } from './db'
import { type Played, shownOf } from './kithCharacter'
import { kept } from './kithName'
import { leaveSeat } from './kithSeats'
import {
  CAMPAIGN_ID,
  campaignBody,
  MAX_CAMPAIGNS,
  MAX_TABLES,
  nameOf,
  randomToken,
  tableId
} from './newTable'
import { MAX_SEATS, type TableRooms, wake } from './tables'

export type KithDeps = {
  sql: Sql
  rooms: TableRooms
  kith: KithBinding | undefined
  /** The request's `waitUntil`: work that is finished though the page closes. */
  waitUntil?: WaitUntil | undefined
}

/** Where a player downloads or deletes their account here (`pages/account.astro`). */
export const ACCOUNT_PAGE: string = `${SITE_ORIGIN}/account/`

/** SQL: the campaign of live table `t` is not deleted. One kept only on its GM's device has no row. */
const THERE = `not exists (select 1 from campaigns c where c.account_id = t.owner_id
  and c.id = t.campaign_id and c.deleted_at is not null)`

/** The campaigns here, as Kith.town keeps them. */
export const kithOf = (deps: KithDeps, which: Which = {}): KithCampaigns =>
  kithCampaigns(tablesOnKith(deps, which))

/**
 * `deleted`: one whose campaign was deleted while its table stayed still has its people, who may
 * leave it, stop play and close it. Kith.town is told there is none.
 */
type Which = { deleted?: true }

function tablesOnKith({ sql, rooms, kith, waitUntil }: KithDeps, which: Which): CampaignSite {
  const there = which.deleted ? 'true' : THERE
  return {
    sql,
    naming: KITH_PEOPLE,
    kith,
    takes: MAX_SEATS,
    nameMax: MAX_NAME,
    newId,
    ...(waitUntil ? { waitUntil } : {}),
    unnamed: true,
    url: campaignId => `${SITE_ORIGIN}/campaigns/g/${campaignId}/`,

    async read(id) {
      const [table, seats] = await Promise.all([
        sql.first<{ campaign_id: string; name: string; owner_id: string }>(
          `select t.campaign_id, t.name, t.owner_id from live_tables t where t.id = ? and ${there}`,
          id
        ),
        sql.all<{ id: string }>(
          // Whoever has never signed in comes last: the first takes it over from its GM.
          `select s.account_id as id from table_seats s join accounts a on a.account_id = s.account_id
           where s.table_id = ?
           order by coalesce(a.discord_id, '') like 'pending:%', s.joined_at, s.account_id`,
          id
        )
      ])
      if (table === null) return null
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
      if (!CAMPAIGN_ID.test(siteCampaignId))
        throw new CampaignRefusal('refused', 'Not a campaign', 400)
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
      const table = await sql.first<{ owner_id: string; gm_name: string }>(
        'select owner_id, gm_name from live_tables where id = ?',
        id
      )
      const handed = table !== null && table.owner_id !== gm.accountId
      if (handed)
        await handTable(sql, {
          id,
          from: table.owner_id,
          to: gm.accountId,
          gmName: gm.name,
          name,
          now,
          newest
        })
      const named = sql.run(
        `update live_tables set name = ? where id = ? and name <> ? and ${newest.sql}`,
        name,
        id,
        name,
        ...latest
      )
      // Newer than the copy it changes, as a device's own save is, so every device takes it.
      const saved = sql.first(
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
      const accounts = (people: readonly { accountId: string }[]) =>
        JSON.stringify(people.map(one => one.accountId))
      const sits = sql.run(
        `insert into table_seats (table_id, account_id, joined_at) select ?, value, ?
         from json_each(?) where ${newest.sql} on conflict do nothing`,
        id,
        now,
        accounts(players),
        ...latest
      )
      const stands =
        goes.length > 0 &&
        sql.run(
          `delete from table_seats where table_id = ?
             and account_id in (select value from json_each(?)) and ${newest.sql}`,
          id,
          accounts(goes),
          ...latest
        )
      const [renamed] = await Promise.all([saved, named, sits, stands])
      await wake(sql, id, rooms)
      const gmName = table === null || handed ? gm.name : table.gm_name
      await rooms(id).keep({ number, name, gm: { ...gm, name: gmName }, players })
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
    async rename(id, name) {
      // The GM's own saved campaign, which names it too, is renamed by the page.
      await sql.run('update live_tables set name = ? where id = ?', name, id)
      await rooms(id).rename(name)
    },
    unseat: (id, accountId) => leaveSeat(sql, rooms, { tableId: id, accountId }, Date.now()),
    async end(id) {
      await sql.run('delete from table_seats where table_id = ?', id)
      // Its row goes last: a room that did not close is found again by the next try.
      await rooms(id).close()
      await sql.run('delete from live_tables where id = ?', id)
    },
    invites: {
      async of(code) {
        const table = await sql.first<{ id: string }>(
          'select id from live_tables where invite = ?',
          code
        )
        return table?.id ?? null
      },
      async code(id) {
        const table = await sql.first<{ invite: string }>(
          'select invite from live_tables where id = ?',
          id
        )
        if (table === null) throw new CampaignRefusal('missing')
        return table.invite
      },
      async renew(id) {
        const invite = randomToken(18)
        await sql.run('update live_tables set invite = ? where id = ?', invite, id)
        return invite
      },
      async seat(id, who) {
        const taken = await sql.first<{ n: number }>(
          'select count(*) as n from table_seats where table_id = ? and account_id <> ?',
          id,
          who.accountId
        )
        if ((taken?.n ?? 0) >= MAX_SEATS)
          throw new CampaignRefusal('full', `A campaign seats ${MAX_SEATS} players at most`)
        // Seated already too: a leaving on its way here from before this is not of this seat.
        await sql.run(
          `insert into table_seats (table_id, account_id, joined_at) values (?, ?, ?)
           on conflict (table_id, account_id) do update set joined_at = excluded.joined_at`,
          id,
          who.accountId,
          Date.now()
        )
        await rooms(id).seat({ accountId: who.accountId, name: nameOf(who) })
      }
    },
    async stillNaming(id) {
      const table = await sql.first<{ at: number | null }>(
        `select t.name_taken_at as at from live_tables t where t.id = ? and ${THERE}`,
        id
      )
      // None for a deleted one, which is never linked.
      return table === null || Date.now() - (table.at ?? 0) < NAMING_MS
    },
    stops: {
      async hear(id, told) {
        if (told.up.length > 0) await wake(sql, id, rooms)
        return (await rooms(id).hearStop(told)) as string[]
      }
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
      async has(id, channelId) {
        const row = await sql.first(
          `select 1 as yes from discord_channels d
             join live_tables t on t.owner_id = d.account_id and t.campaign_id = d.campaign_id
           where t.id = ? and d.channel_id = ?`,
          id,
          channelId
        )
        return row !== null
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
           on conflict do nothing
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
