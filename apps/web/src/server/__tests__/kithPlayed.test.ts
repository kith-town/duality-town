import { expect, it } from 'bun:test'
import { characters } from '../kithPlayed'
import { TableLogic } from '../table/room'
import type { TableRoomStub } from '../tables'
import { roomSql, testSql } from './db'

/** Who plays whom, as Kith.town reads it each time it shows a campaign's characters. */

const ASKED = { kithCampaignId: 'c1', siteCampaignId: 'camp1' }

function world() {
  const sql = testSql()
  const run = (text: string, ...args: (string | number | null)[]) =>
    sql.sqlite.query(text).run(...args)
  for (const [id, discord, central] of [
    ['gm', '900000000000000001', null],
    ['rae', '900000000000000002', null],
    ['kit', null, 'kith:k-kit'],
    ['nob', null, null]
  ] as const)
    run(
      'insert into accounts (account_id, discord_id, central_id, created_at, updated_at) values (?, ?, ?, 0, 0)',
      id,
      discord,
      central
    )
  run(
    `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
     values ('t1', 'gm', 'camp1', 'i', 'T', 'Ash', 0, 'c1')`
  )
  for (const [at, who] of ['rae', 'kit', 'nob'].entries())
    run("insert into table_seats (table_id, account_id, joined_at) values ('t1', ?, ?)", who, at)
  const save = (who: string, id: string, body: object, deleted: number | null = null) =>
    run(
      `insert into characters (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, 0, ?)
       on conflict (account_id, id) do update set body = excluded.body, deleted_at = excluded.deleted_at`,
      who,
      id,
      JSON.stringify({ id, ...body }),
      deleted
    )
  const room = new TableLogic(roomSql())
  const state = { open: true }
  const rooms = () =>
    ({
      ensure: async (init: never, players: { accountId: string; name: string }[]) => {
        if (room.isOpen()) return
        room.open(init)
        for (const p of players) room.seat(p, 1)
      },
      assign: async (who: string, character: unknown) => room.assign(who, character),
      played: async (who: string[]) => (state.open ? who.map(a => room.playedBy(a)) : null)
    }) as unknown as TableRoomStub
  const ask = async (input: unknown = ASKED) => (await characters(sql, rooms, input)).characters
  return { run, save, room, ask, state }
}

it('says each player’s character as it was last saved, by the name Kith.town has for them', async () => {
  const { save, room, ask } = world()
  // Nobody has brought one, which is an answer.
  expect(await ask()).toEqual([])
  save('rae', 'wren', { name: 'Wren' })
  save('kit', 'moss', { name: 'Moss' })
  save('nob', 'nemo', { name: 'Nemo' })
  for (const [who, id] of [
    ['rae', 'wren'],
    ['kit', 'moss'],
    ['nob', 'nemo']
  ] as const)
    room.assign(who, { id, name: id })
  expect(await ask()).toEqual([
    {
      person: '900000000000000002',
      name: 'Wren',
      sheetUrl: 'https://duality.town/build/c/wren/'
    },
    { person: 'account:k-kit', name: 'Moss', sheetUrl: 'https://duality.town/build/c/moss/' }
  ])
  // Renamed and made private, with the table none the wiser; and one deleted.
  save('rae', 'wren', { name: 'Wren the Bold', private: true })
  save('kit', 'moss', { name: 'Moss' }, 1)
  expect(await ask()).toEqual([
    { person: '900000000000000002', name: 'Wren the Bold', sheetUrl: null }
  ])
  // Not saved to their account, it has no page yet; with no name, it isn't shown.
  room.assign('rae', { id: 'unsaved', name: ' Tansy ' })
  room.assign('kit', { id: 'nameless', name: '' })
  expect(await ask()).toEqual([{ person: '900000000000000002', name: 'Tansy', sheetUrl: null }])
})

it('has a character that waited for its seat', async () => {
  const { run, save, ask } = world()
  save('rae', 'wren', { name: 'Wren' })
  run("update table_seats set pending_character = 'wren' where account_id = 'rae'")
  expect(await ask()).toMatchObject([{ name: 'Wren' }])
})

it('never answers that nobody has one when it can’t say', async () => {
  const { state, run, ask } = world()
  await expect(ask({ ...ASKED, siteCampaignId: 'other' })).rejects.toThrow()
  await expect(ask({ ...ASKED, kithCampaignId: 'other' })).rejects.toThrow()
  await expect(ask({})).rejects.toThrow()
  state.open = false
  await expect(ask()).rejects.toThrow()
  run("delete from live_tables where id = 't1'")
  await expect(ask()).rejects.toThrow()
})
