import { beforeEach, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { handleCharacters } from '../characters'
import { handleGmSheet } from '../gmSheets'
import { TableLogic } from '../table/room'
import { handleTables, type TableRooms } from '../tables'
import { roomSql, testSql } from './db'

/** A GM's edits of their players' sheets (`src/server/gmSheets.ts`). */

const ORIGIN = 'https://duality.town'
const who = (accountId: string, name: string): Identity => ({
  accountId,
  discordId: accountId,
  name,
  avatarUrl: null,
  admin: false
})
const GM = who('acct-gm', 'Morgan')
const RAE = who('acct-rae', 'Rae')
const OTHER = who('acct-other', 'Kit')
const TABLE = 'table0001'
const ash = {
  id: 'ash-1',
  version: 1,
  updatedAt: 10,
  name: 'Ash',
  play: { hp: 0, notes: 'I am the traitor' }
}

let sql: ReturnType<typeof testSql>
let room: TableLogic

const rooms: TableRooms = () =>
  ({
    ensure: async (...[init, players]: [never, never]) => void room.ensure(init, players, 1),
    characterOf: async (account: string) => room.characterOf(account),
    gmEdited: async (...[account, c]: [string, never]) => room.gmEdited(account, c)
  }) as unknown as ReturnType<TableRooms>

const call = async (me: Identity | null, ops?: object[], player = RAE.accountId, from = ORIGIN) => {
  const res = await handleGmSheet(
    new Request(`${ORIGIN}/api/tables/${TABLE}/sheets/${player}/`, {
      method: ops ? 'POST' : 'GET',
      headers: { origin: from },
      ...(ops ? { body: JSON.stringify({ ops }) } : {})
    }),
    sql,
    async () => me,
    rooms,
    1000
  )
  if (!res) throw new Error('no answer')
  return res
}
const hit = (hp: number, baseSeq: number) => ({
  id: crypto.randomUUID(),
  unitId: ash.id,
  baseSeq,
  at: 5,
  kind: 'manual',
  source: 'page',
  patch: { play: { hp, notes: '' } }
})
const saved = () =>
  JSON.parse(
    (sql.sqlite.query('select body from characters where id = ?').get(ash.id) as { body: string })
      .body
  )

beforeEach(() => {
  sql = testSql()
  room = new TableLogic(roomSql())
  for (const each of [GM, RAE, OTHER])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, name, created_at, updated_at) values (?, ?, ?, 0, 0)'
      )
      .run(each.accountId, each.accountId, each.name)
  sql.sqlite
    .query(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
       values (?, ?, 'camp1', 'invite', 'Marlowe', 'Morgan', 0)`
    )
    .run(TABLE, GM.accountId)
  sql.sqlite
    .query('insert into table_seats (table_id, account_id, joined_at) values (?, ?, 0)')
    .run(TABLE, RAE.accountId)
  sql.sqlite
    .query('insert into characters (account_id, id, body, updated_at) values (?, ?, ?, ?)')
    .run(RAE.accountId, ash.id, JSON.stringify(ash), ash.updatedAt)
  room.open({
    id: TABLE,
    gm: { accountId: GM.accountId, name: 'Morgan' },
    name: 'Marlowe',
    fear: 0,
    countdowns: []
  })
  room.seat({ accountId: RAE.accountId, name: 'Rae' }, 1)
  room.assign(RAE.accountId, { ...ash, play: { ...ash.play, notes: '' } })
})

it('saves the GM’s edit to the player’s account, tells the room, and keeps the notes private', async () => {
  const res = await call(GM, [hit(3, 10)])
  expect(res.status).toBe(200)
  const said = await res.text()
  expect(said).not.toContain('traitor')
  expect(saved().play).toEqual({ hp: 3, notes: 'I am the traitor' })
  const seat = room.snapshot(RAE.accountId)?.seats[0]?.character
  expect(seat).toMatchObject({ play: { hp: 3, notes: '' }, updatedAt: saved().updatedAt })
})

it('lists it for the player as a GM edit', async () => {
  await call(GM, [hit(3, 10)])
  const res = await handleCharacters(
    new Request(`${ORIGIN}/api/characters/${ash.id}/gm-edits/`),
    sql,
    async () => RAE
  )
  expect(await res?.json()).toMatchObject({
    edits: [{ field: 'play', before: { hp: 0 }, after: { hp: 3 }, source: 'gm-edit' }]
  })
})

it('counts it for the player’s header, and for nobody else', async () => {
  const waiting = async (me: Identity) =>
    (
      await handleTables(new Request(`${ORIGIN}/api/tables/waiting/`), sql, async () => me, rooms)
    )?.json()
  expect(await waiting(RAE)).toEqual({ account: RAE.accountId, items: [], edits: [] })
  await call(GM, [hit(3, 10)])
  sql.sqlite.query('update saved_ops set at = ?').run(Date.now())
  // In no campaign, its sheet has nothing to say of a GM.
  expect(await waiting(RAE)).toMatchObject({ edits: [] })
  sql.sqlite
    .query(`update characters set body = json_set(body, '$.campaign', json('{"table":"t"}'))`)
    .run()
  expect(await waiting(RAE)).toMatchObject({
    edits: [{ id: ash.id, name: 'Ash', href: '/build/c/ash-1/' }]
  })
  expect(await waiting(GM)).toMatchObject({ edits: [] })
  sql.sqlite.query('update characters set deleted_at = 1').run()
  expect(await waiting(RAE)).toMatchObject({ edits: [] })
})

it('leaves the build, the artwork and the sharing to the player', async () => {
  for (const patch of [{ levels: [] }, { class: 'bard' }, { portrait: null }, { private: true }])
    expect((await call(GM, [{ ...hit(3, 10), patch }])).status).toBe(400)
  expect((await call(GM, [{ ...hit(3, 10), patch: {}, unset: ['traits'] }])).status).toBe(400)
  expect(saved()).toEqual(ash)
})

it('is the GM’s alone, for a character brought to their campaign', async () => {
  expect((await call(null)).status).toBe(401)
  expect((await call(OTHER)).status).toBe(404)
  // A player can't, not even to their own seat: theirs is the Builder.
  expect((await call(RAE, [hit(3, 10)])).status).toBe(403)
  expect((await call(GM, [hit(3, 10)], OTHER.accountId)).status).toBe(404)
  expect((await call(GM, [hit(3, 10)], RAE.accountId, 'https://elsewhere.test')).status).toBe(403)
  room.dropCharacter(RAE.accountId, ash.id)
  expect((await call(GM, [hit(3, 10)])).status).toBe(404)
  expect(saved()).toEqual(ash)
})

it('never puts an older copy over the room’s newer one', () => {
  expect(room.gmEdited(RAE.accountId, { ...ash, updatedAt: 9 })).toBe(false)
  expect(room.gmEdited(RAE.accountId, { ...ash, id: 'another', updatedAt: 99 })).toBe(false)
})
