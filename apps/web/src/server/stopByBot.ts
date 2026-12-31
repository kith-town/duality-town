/**
 * The X-Card from Discord (`/duality x-card`, `apps/discord-bot/src/stop.ts`):
 * the press and the lift the site's own button makes (`./stop.ts`), for whoever
 * could make them here, the GM and everybody with a seat.
 */

import type { BotStore, StopPerson, StopTable } from 'discord-bot/store'
import type { RelayBinding } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import type { StopPressed } from '../table/protocol'
import type { Sql } from './db'
import { notAway } from './kithAway'
import { liftAt, pressAt, type StopReach } from './stop'
import { type TableRooms, wake } from './tables'

type Row = StopTable & { owner_id: string; campaign_id: string; kith_campaign_id: string | null }

const shown = ({ id, name }: Row): StopTable => ({ id, name: name || 'Untitled campaign' })

export function stopByBot(
  sql: Sql,
  rooms: TableRooms | undefined,
  kith: KithBinding | undefined,
  bot: RelayBinding | undefined,
  /** Finishes a press the bot stopped waiting for: Discord gives it three seconds. */
  waitUntil: (work: Promise<unknown>) => void = () => {}
): Pick<BotStore, 'stopTables' | 'pressStop' | 'liftStop'> {
  const theirs = (accountId: string): Promise<Row[]> =>
    sql.all<Row>(
      `select t.id, t.name, t.owner_id, t.campaign_id, k.kith_campaign_id
       from live_tables t left join kith_campaigns k on k.id = t.id
       where ${notAway('t')} and (t.owner_id = ? or exists (
         select 1 from table_seats s where s.table_id = t.id and s.account_id = ?))
       order by t.name, t.id`,
      accountId,
      accountId
    )

  /** The campaigns the first bound one of these channels plays, whoever is in them. */
  const boundTo = async (channelIds: string[]) => {
    for (const channelId of channelIds) {
      const bound = await sql.all<Pick<Row, 'owner_id' | 'campaign_id'>>(
        `select account_id as owner_id, campaign_id from discord_channels where channel_id = ?`,
        channelId
      )
      if (bound.length > 0) return bound
    }
    return []
  }

  const reach = (all: TableRooms, id: string): StopReach => ({
    sql,
    room: all(id),
    kith,
    bot,
    open: () => wake(sql, id, all)
  })

  const press = async (who: StopPerson, row: Row, by: number) => {
    if (!rooms) return { no: 'failed' as const }
    const says = (stop: StopPressed, sending: boolean) => ({
      up: { ...shown(row), ...stop, sending, runs: row.owner_id === who.accountId }
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    let early = (_: ReturnType<typeof says>) => {}
    const soon = new Promise<ReturnType<typeof says>>(resolve => {
      early = resolve
    })
    const pressing = pressAt(reach(rooms, row.id), who, row, at => {
      const up = { at, posted: false, unconfirmed: false, trying: false }
      timer = setTimeout(() => early(says(up, true)), Math.max(0, by - Date.now()))
    }).finally(() => clearTimeout(timer))
    waitUntil(pressing)
    const done = pressing.then(stop => (stop ? says(stop, false) : { no: 'failed' as const }))
    return Promise.race([done, soon])
  }

  return {
    stopTables: async accountId => (await theirs(accountId)).map(shown),

    async pressStop(who, { table, channelIds, within }) {
      const by = Date.now() + within
      const mine = await theirs(who.accountId)
      if (table !== null) {
        const typed = table.trim().toLowerCase()
        const picked = mine.find(row => row.id === table)
        if (picked) return press(who, picked, by)
        const named = mine.filter(row => shown(row).name.trim().toLowerCase() === typed)
        const [only, another] = named
        if (another) return { pick: named.map(shown) }
        return only ? press(who, only, by) : { no: 'not-yours' }
      }
      const bound = await boundTo(channelIds)
      const here = mine.filter(row =>
        bound.some(b => row.owner_id === b.owner_id && row.campaign_id === b.campaign_id)
      )
      const [one, more] = here
      if (more) return { pick: here.map(shown) }
      if (one) return press(who, one, by)
      const [first, second] = mine
      if (!first) return { no: 'none' }
      // In another campaign's channel, theirs is never paused unasked.
      if (second || bound.length > 0) return { pick: mine.map(shown) }
      return press(who, first, by)
    },

    async liftStop(who, table, at) {
      const row = (await theirs(who.accountId)).find(({ id }) => id === table)
      if (!row || !rooms) return false
      const { lifted, telling } = await liftAt(reach(rooms, row.id), who, row, at)
      if (telling) waitUntil(telling)
      return lifted
    }
  }
}
