import { type CampaignCopy, type CampaignPerson, kithGateway } from 'kithtown/client'
import { type FakeKith, fakeKith } from 'kithtown/client/testing'
import type { TableInfo } from '../../table/protocol'
import type { Identity } from '../auth/index'
import { handleCampaigns } from '../campaigns'
import type { Sql } from '../db'
import { ACCOUNT_PAGE, kithOf } from '../kithTables'
import { TableLogic } from '../table/room'
import { handleTables, type TableRooms } from '../tables'
import { roomSql, testSql } from './db'

/** A campaign linked to the fake Kith.town, for a test: what Kith sends is taken as it would be. */

const ORIGIN = 'https://duality.town'

/** The channel the fake Kith's own campaign page names. */
export const CHANNEL = { guildId: '100000000000000001', channelId: '200000000000000002' }

/** Somebody as a copy names them, by their Discord id or `account:<id>`. */
export const person = (id: string, more: Partial<CampaignPerson> = {}): CampaignPerson => ({
  person: `p${id}`,
  ...(id.startsWith('account:') ? { accountId: id.slice(8) } : { discordId: id }),
  name: `Player ${id}`,
  avatarUrl: null,
  ...more
})

/** Kith's calls to this site. */
export const kithCalls = (sql: Sql, rooms: TableRooms, kith?: FakeKith) =>
  kithOf({ sql, rooms, kith: kith?.binding }).calls({ caller: 'kith' }, ACCOUNT_PAGE)

/** Kith sends the campaign as it is now, `more` changed on it since. */
export async function send(
  sql: Sql,
  rooms: TableRooms,
  kith: FakeKith,
  more: Partial<CampaignCopy> = {}
) {
  if (kith.state.copy === null) throw new Error('not linked')
  kith.state.copy = { ...kith.state.copy, number: kith.state.copy.number + 1, ...more }
  return kithCalls(sql, rooms, kith).campaign(kith.state.copy)
}

/** Link table `id` to the fake Kith's own campaign, as its GM picking it there does. */
export async function link(
  sql: Sql,
  rooms: TableRooms,
  kith: FakeKith,
  id: string,
  more: Partial<CampaignCopy> = {}
): Promise<void> {
  const table = await sql.first<{ campaign_id: string; name: string; gm: string }>(
    `select t.campaign_id, t.name, a.discord_id as gm from live_tables t
       join accounts a on a.account_id = t.owner_id where t.id = ?`,
    id
  )
  if (table === null) throw new Error('no such table')
  const seats = await sql.all<{ person: string }>(
    `select a.discord_id as person from table_seats s join accounts a on a.account_id = s.account_id
     where s.table_id = ? order by s.joined_at`,
    id
  )
  await kithGateway(kith.binding, table.gm).siteCampaign({
    siteCampaignId: table.campaign_id,
    name: table.name,
    campaignId: 'c1',
    site: { url: `${ORIGIN}/`, takes: 12, players: seats }
  })
  await send(sql, rooms, kith, { channel: kith.state.channel ? CHANNEL : null, ...more })
}

export const who = (n: string, discordId: string): Identity => ({
  accountId: `acct-${n}`,
  discordId,
  name: n,
  avatarUrl: null,
  admin: false
})
export const GM = who('gm', '111111111111111111')
export const RAE = who('rae', '222222222222222222')
export const KIT = who('kit', '333333333333333333')

/** A site with rooms that keep what they are told, and a Kith.town; Rae and Kit have accounts, and no seats. */
export function world() {
  const sql = testSql()
  const kith = fakeKith({ gm: GM.discordId, players: [] })
  const signUp = (one: Identity) =>
    sql.run(
      `insert into accounts (account_id, discord_id, name, created_at, updated_at)
       values (?, ?, ?, 0, 0)`,
      one.accountId,
      one.discordId,
      one.name
    )
  for (const one of [GM, RAE, KIT]) void signUp(one)
  const logics = new Map<string, TableLogic>()
  /** Every room answers, or none does. */
  const at = { rooms: true, sentAway: 0, now: Date.now() }
  // Never behind the real clock, which the kit seats people by: a seat newer than a leaving stays.
  const tick = () => {
    at.now = Math.max(at.now + 1, Date.now())
    return at.now
  }
  const room = (id: string) => {
    const logic = logics.get(id) ?? new TableLogic(roomSql())
    logics.set(id, logic)
    return logic
  }
  const rooms: TableRooms = id =>
    new Proxy({} as ReturnType<TableRooms>, {
      get:
        (_, name) =>
        async (...said: never[]) => {
          if (!at.rooms) throw new Error('room down')
          if (name === 'sendAway') at.sentAway++
          else if (name === 'close') room(id).wipe()
          else if (name === 'ensure') {
            room(id).ensure(said[0] as never, said[1] as never, at.now)
          } else if (name === 'keep') room(id).keep(said[0] as never, at.now)
          else if (name === 'gmRolled' || name === 'markOut' || name === 'outToday')
            return (room(id)[name] as (...a: unknown[]) => unknown)(...said, at.now)
          else if (name === 'seat') room(id).seat(said[0] as never, at.now)
          else return (room(id)[name as 'rename'] as (...a: never[]) => unknown)(...said)
          return undefined
        }
    })
  const ask = (method: string, path: string, body?: unknown) =>
    new Request(`${ORIGIN}/api/${path}`, {
      method,
      headers: { origin: ORIGIN },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  const tables = async (as: Identity, method: string, path = '', body?: unknown) =>
    (await handleTables(
      ask(method, `tables/${path}`, body),
      sql,
      async () => as,
      rooms,
      tick(),
      kith.binding
    )) as Response
  const campaigns = async (as: Identity, method: string, path: string, body?: unknown) =>
    (await handleCampaigns(
      ask(method, `campaigns/${path}`, body),
      sql,
      async () => as,
      rooms,
      tick(),
      kith.binding
    )) as Response
  /** Its GM saves the campaign, made before linking was asked for. */
  const save = (name: string, more: object = {}) =>
    campaigns(GM, 'PUT', 'camp1/', {
      id: 'camp1',
      version: 1,
      createdAt: 5,
      updatedAt: tick(),
      name,
      ...more
    })
  const open = async (name = 'Marlowe') =>
    (await (
      await tables(GM, 'POST', '', {
        campaignId: 'camp1',
        name,
        createdAt: 5,
        fear: 0,
        countdowns: []
      })
    ).json()) as TableInfo
  /** What the site has: who runs it, its names, who sits, and what its room shows. */
  const here = async () => {
    const table = await sql.first<{ id: string; owner_id: string; name: string }>(
      'select id, owner_id, name from live_tables'
    )
    if (table === null) return null
    const saved = await sql.first<{ body: string }>(
      'select body from campaigns where account_id = ? and deleted_at is null',
      table.owner_id
    )
    const seats = await sql.all<{ id: string }>(
      'select account_id as id from table_seats order by account_id'
    )
    const shown = room(table.id).snapshot(table.owner_id)
    return {
      gm: table.owner_id,
      name: table.name,
      saved: saved && (JSON.parse(saved.body) as { name: string }).name,
      seats: seats.map(s => s.id),
      room: shown && {
        gm: shown.gm.accountId,
        name: shown.name,
        seats: shown.seats.map(s => s.accountId).sort()
      }
    }
  }
  const said = (more: Partial<CampaignCopy> = {}) => send(sql, rooms, kith, more)
  return { sql, kith, signUp, at, rooms, room, tables, campaigns, save, open, here, send: said }
}
