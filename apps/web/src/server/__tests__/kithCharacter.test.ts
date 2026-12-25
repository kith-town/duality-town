import { describe, expect, it } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import { type Played, tellCharacter, tellSaved } from '../kithCharacter'
import { tableFor } from '../kithTable'
import { tellUntold } from '../kithUntold'
import { TableLogic } from '../table/room'
import type { TableRoomStub } from '../tables'
import { roomSql, testSql } from './db'

/** What a player plays at a table, on their Kith.town seat. */

const RAE = 'acct-rae'
const MARLOWE: Played = { id: 'marlowe', name: 'Marlowe', private: false }

function world() {
  const sql = testSql()
  const kith = fakeKith()
  for (const [id, discord] of [
    ['acct-gm', '1'],
    [RAE, '2']
  ] as const)
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(id, discord)
  const seat = (tableId: string, kithId: string | null) => {
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
         values (?, 'acct-gm', ?, ?, 'T', 'Ash', 0, ?)`
      )
      .run(tableId, `camp-${tableId}`, `invite-${tableId}`, kithId)
    sql.sqlite
      .query('insert into table_seats (table_id, account_id, joined_at) values (?, ?, 0)')
      .run(tableId, RAE)
  }
  const save = (id: string, body: object | null, deleted: number | null = null) =>
    sql.sqlite
      .query(
        `insert into characters (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, 0, ?)
         on conflict (account_id, id) do update set body = excluded.body, deleted_at = excluded.deleted_at`
      )
      .run(RAE, id, JSON.stringify({ id, ...body }), deleted)
  const tell = (tableId: string, played: Played | null) =>
    tellCharacter(kith.binding, sql, { tableId, accountId: RAE }, played)
  const sent = () => kith.state.characters.map(c => c.body)
  return { sql, kith, seat, save, tell, sent }
}

const OFF = { name: null, sheetUrl: null }

describe('the character a player plays, on Kith.town', () => {
  it('shows its name and sheet, as the player, and comes off once they play none', async () => {
    const { kith, seat, save, tell, sent } = world()
    seat('t1', 'c1')
    save('marlowe', MARLOWE)
    expect(await tell('t1', MARLOWE)).toBe(true)
    expect(kith.state.characters).toEqual([
      {
        viewer: '2',
        body: { name: 'Marlowe', sheetUrl: 'https://duality.town/build/c/marlowe/' }
      }
    ])
    expect(await tell('t1', null)).toBe(true)
    expect(sent()[1]).toEqual(OFF)
    // Off already: Kith is not told again.
    expect(await tell('t1', null)).toBe(true)
    expect(sent()).toHaveLength(2)
  })

  it('keeps back the address of a private sheet, or one that isn’t theirs', async () => {
    const { seat, save, tell, sent } = world()
    seat('t1', 'c1')
    save('marlowe', MARLOWE)
    save('marlowe', { ...MARLOWE, private: true })
    // The table hasn't heard it is private.
    await tell('t1', MARLOWE)
    await tell('t1', { ...MARLOWE, id: 'somebody-elses', name: 'Other' })
    expect(sent()).toEqual([
      { name: 'Marlowe', sheetUrl: null },
      { name: 'Other', sheetUrl: null }
    ])
  })

  it('says nothing of a seat that never brought one, or a campaign that isn’t linked', async () => {
    const { seat, save, tell, sent } = world()
    seat('t1', 'c1')
    seat('t2', null)
    save('marlowe', MARLOWE)
    await tell('t1', null)
    expect(await tell('t2', MARLOWE)).toBe(false)
    expect(sent()).toEqual([])
  })

  it('is the one they play at the table Kith seats, not at another of the same campaign', async () => {
    const { sql, seat, save, tell, sent } = world()
    for (const id of ['t1', 't2']) seat(id, 'c1')
    save('marlowe', MARLOWE)
    save('quill', { name: 'Quill' })
    const kept = (await tableFor(sql, 'c1'))?.id ?? ''
    const other = kept === 't1' ? 't2' : 't1'
    await tell(kept, MARLOWE)
    expect(await tell(other, { ...MARLOWE, id: 'quill', name: 'Quill' })).toBe(false)
    expect(await tell(other, null)).toBe(false)
    expect(sent()).toMatchObject([{ name: 'Marlowe' }])
    // With no seat there, theirs is the one they play at the other.
    sql.sqlite.query('delete from table_seats where table_id = ?').run(kept)
    expect(await tell(other, null)).toBe(true)
    expect(sent().at(-1)).toEqual(OFF)
  })

  it('comes off though Kith’s answer to taking it was lost', async () => {
    const { kith, seat, save, tell, sent } = world()
    seat('t1', 'c1')
    save('marlowe', MARLOWE)
    kith.state.up = false
    expect(await tell('t1', MARLOWE)).toBe(false)
    kith.state.up = true
    await tell('t1', null)
    // It may land there late: said once more, then no more.
    await tell('t1', null)
    await tell('t1', null)
    expect(sent()).toEqual([OFF, OFF])
  })

  it('comes off when they play one with no name', async () => {
    const { seat, save, tell, sent } = world()
    seat('t1', 'c1')
    save('marlowe', MARLOWE)
    await tell('t1', MARLOWE)
    await tell('t1', { ...MARLOWE, id: 'nobody', name: '' })
    expect(sent().at(-1)).toEqual(OFF)
  })

  it('is taken off again later when Kith was away', async () => {
    const { kith, seat, save, tell, sent } = world()
    seat('t1', 'c1')
    save('marlowe', MARLOWE)
    await tell('t1', MARLOWE)
    kith.state.up = false
    expect(await tell('t1', null)).toBe(false)
    kith.state.up = true
    expect(await tell('t1', null)).toBe(true)
    expect(sent().at(-1)).toEqual(OFF)
  })

  it('comes off when it is deleted, and only then', async () => {
    const { sql, seat, save, tell, sent } = world()
    seat('t1', 'c1')
    seat('t2', null)
    save('marlowe', MARLOWE)
    const room = new TableLogic(roomSql())
    room.open({
      id: 't1',
      gm: { accountId: 'acct-gm', name: 'Ash' },
      name: 'T',
      fear: 0,
      countdowns: []
    })
    room.seat({ accountId: RAE, name: 'Rae' }, 1)
    room.assign(RAE, { ...MARLOWE, name: ' Marlowe ', level: 3 })
    const rooms = (id: string) =>
      ({
        characterOf: async (a: string) => room.characterOf(a),
        tellKith: (a: string) => tell(id, room.playedBy(a))
      }) as unknown as TableRoomStub
    await rooms('t1').tellKith(RAE)
    save('quill', null, 1)
    await tellSaved(sql, rooms, RAE, 'quill')
    expect(sent()).toMatchObject([{ name: 'Marlowe' }])
    save('marlowe', null, 1)
    await tellSaved(sql, rooms, RAE, 'marlowe')
    expect(sent()).toMatchObject([{ name: 'Marlowe' }, OFF])
  })
})

describe('a character Kith.town never heard of', () => {
  /** Rooms where Rae plays Marlowe since before anything was said. */
  function seated() {
    const w = world()
    w.save('marlowe', MARLOWE)
    const asked: string[] = []
    const rooms = (id: string) =>
      ({
        ensure: async () => undefined,
        tellKith: (account: string) => {
          asked.push(account)
          return w.tell(id, MARLOWE)
        }
      }) as unknown as TableRoomStub
    const run = () => tellUntold({ sql: w.sql, rooms, kith: w.kith.binding })
    return { ...w, asked, run }
  }

  it('is said within the hour, without its player opening anything, and once', async () => {
    const { seat, sent, asked, run } = seated()
    seat('t1', 'c1')
    seat('t2', null)
    expect(await run()).toEqual({ told: 1, left: 0 })
    expect(sent()).toMatchObject([{ name: 'Marlowe' }])
    expect(await run()).toEqual({ told: 0, left: 0 })
    expect(asked).toEqual([RAE])
  })

  it('is said again until Kith.town takes it, and to a campaign it is linked to later', async () => {
    const { sql, kith, seat, save, tell, sent, asked, run } = seated()
    seat('t1', 'c1')
    await run()
    kith.state.up = false
    save('marlowe', { ...MARLOWE, name: 'Marlowe Vane' })
    await tell('t1', MARLOWE)
    expect(await run()).toEqual({ told: 0, left: 1 })
    kith.state.up = true
    expect(await run()).toEqual({ told: 1, left: 0 })
    expect(sent().at(-1)).toMatchObject({ name: 'Marlowe Vane' })
    // Linked to another: that one hasn't heard.
    await sql.run("update live_tables set kith_campaign_id = 'c2'")
    asked.length = 0
    await run()
    expect(asked).toEqual([RAE])
    // Let go and linked again: it may have changed meanwhile, unsaid.
    await sql.run('update table_seats set kith_told = ?', 'c2')
    await sql.run('update live_tables set kith_campaign_id = null')
    await sql.run("update live_tables set kith_campaign_id = 'c2'")
    await run()
    expect(asked).toEqual([RAE, RAE])
  })

  it('goes behind the others when its room can’t be reached', async () => {
    const { sql, kith, seat } = seated()
    seat('t1', 'c1')
    const down = () => {
      throw new Error('room down')
    }
    const rooms = () => ({ ensure: down }) as unknown as TableRoomStub
    expect(await tellUntold({ sql, rooms, kith: kith.binding })).toEqual({ told: 0, left: 1 })
    const row = await sql.first<{ at: number }>('select kith_tried_at as at from table_seats')
    expect(row?.at).toBeGreaterThan(0)
  })

  it('waits while its campaign is hidden on Kith.town', async () => {
    const { sql, seat, asked, run } = seated()
    seat('t1', 'c1')
    await sql.run("insert into kith_away (kith_campaign_id, away_at) values ('c1', 0)")
    await run()
    expect(asked).toEqual([])
    await sql.run('delete from kith_away')
    expect(await run()).toEqual({ told: 1, left: 0 })
  })
})
