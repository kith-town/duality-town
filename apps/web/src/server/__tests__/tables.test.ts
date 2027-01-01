import { describe, expect, it } from 'bun:test'
import type { KithBinding } from 'kithtown/client'
import { MEMBER_HEADER } from 'kithtown/kith/worker/rooms'
import type { Countdown } from '../../campaigns/encounter'
import type { TableInfo } from '../../table/protocol'
import { readClientMessage } from '../../table/protocol'
import type { Identity } from '../auth/index'
import { forgetAccount } from '../auth/store'
import { handleCharacters } from '../characters'
import { leaveSeat } from '../kithSeats'
import { MAX_SUGGESTIONS, SESSION_AGAIN_MS, TableLogic } from '../table/room'
import { giveUpTables } from '../tableClose'
import { handleTables, MAX_SEATS, type TableRooms, tableSocket } from '../tables'
import { roomSql, testSql } from './db'

/** Live tables: the doors (`src/server/tables.ts`) and the room's rules (`src/server/table/room.ts`). */

const ORIGIN = 'https://duality.town'
const GM: Identity = {
  accountId: 'acct-gm',
  discordId: '1',
  name: 'Morgan',
  avatarUrl: null,
  admin: false
}
const RAE: Identity = {
  accountId: 'acct-rae',
  discordId: '2',
  name: 'Rae',
  avatarUrl: null,
  admin: false
}
const KIT: Identity = {
  accountId: 'acct-kit',
  discordId: '3',
  name: 'Kit',
  avatarUrl: null,
  admin: false
}

const clock: Countdown = {
  id: 'cd1',
  name: 'The bridge burns',
  kind: 'standard',
  start: 4,
  value: 4,
  loop: false,
  triggered: 0
}

function world(kith?: KithBinding) {
  const sql = testSql()
  for (const who of [GM, RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, name, created_at, updated_at) values (?, ?, ?, 0, 0)'
      )
      .run(who.accountId, who.discordId, who.name)
  const logics = new Map<string, TableLogic>()
  const closed: string[] = []
  const logic = (id: string) => {
    let l = logics.get(id)
    if (!l) {
      l = new TableLogic(roomSql())
      logics.set(id, l)
    }
    return l
  }
  const rooms: TableRooms = id => ({
    open: async init => logic(id).open(init),
    seat: async p => logic(id).seat(p, 1),
    unseat: async a => logic(id).unseat(a),
    assign: async (a, c) => logic(id).assign(a, c),
    dropCharacter: async (a, c) => logic(id).dropCharacter(a, c),
    addFear: async f => logic(id).addFear(f),
    characterOf: async a => logic(id).characterOf(a),
    played: async who => who.map(a => logic(id).playedBy(a)),
    stop: async p => logic(id).stop(p, 'press', 1),
    stopTaken: async (press, kithId) => logic(id).stopTaken(press, kithId),
    stopTurn: async at => logic(id).stopTurn(at, 1),
    stopPosted: async (at, how) => logic(id).stopPosted(at, how),
    stopTold: async (at, how) => logic(id).stopTold(at, how),
    liftStop: async (a, at) => logic(id).liftStop(a, at),
    hearStop: async told => logic(id).hearStop(told, 1),
    ensure: async (init, players) => {
      logic(id).ensure(init, players, 1)
    },
    close: async () => {
      closed.push(id)
      logic(id).wipe()
    },
    sendAway: async () => {},
    keep: async kept => void logic(id).keep(kept, 1),
    letGo: async () => void logic(id).letGo(),
    rename: async name => void logic(id).rename(name),
    fetch: async r => new Response(r.headers.get(MEMBER_HEADER), { status: 200 })
  })
  const call = async (who: Identity | null, method: string, path = '', body?: unknown) => {
    const res = await handleTables(
      new Request(`${ORIGIN}/api/tables/${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      sql,
      async () => who,
      rooms,
      1000,
      kith
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const open = async (campaignId = 'camp1', extra: object = {}) =>
    (await (
      await call(GM, 'POST', '', {
        campaignId,
        name: 'Marlowe',
        fear: 2,
        countdowns: [clock],
        ...extra
      })
    ).json()) as TableInfo
  const list = async (who: Identity) =>
    ((await (await call(who, 'GET')).json()) as { tables: TableInfo[] }).tables
  const socket = (who: Identity | null, id: string, origin = ORIGIN) =>
    tableSocket(
      new Request(`${ORIGIN}/api/tables/${id}/socket/`, {
        headers: { upgrade: 'websocket', origin, [MEMBER_HEADER]: 'forged' }
      }),
      id,
      sql,
      async () => who,
      rooms
    )
  return { sql, call, open, list, socket, logic, closed, rooms }
}

describe('live tables', () => {
  it('need sign-in, and refuse writes from another site', async () => {
    const { call } = world()
    expect((await call(null, 'GET')).status).toBe(401)
    const res = await handleTables(
      new Request(`${ORIGIN}/api/tables/`, { method: 'POST', headers: { origin: 'https://x.y' } }),
      testSql(),
      async () => GM,
      () => {
        throw new Error('no room')
      }
    )
    expect(res?.status).toBe(403)
  })

  it('open one table per campaign, with an invite only the GM sees', async () => {
    const { open, list, logic } = world()
    const t = await open()
    expect(t.role).toBe('gm')
    expect(t.invite?.length).toBeGreaterThan(16)
    expect((await open()).id).toBe(t.id)
    expect(await list(GM)).toHaveLength(1)
    const snap = logic(t.id).snapshot(GM.accountId)
    expect(snap?.fear).toBe(2)
    expect(snap?.countdowns).toEqual([clock])
    expect(snap?.gm.name).toBe('Morgan')
  })

  it('seat a player by invite, and list the table for them without its invite', async () => {
    const { call, open, list, logic } = world()
    const t = await open()
    const joined = (await (
      await call(RAE, 'POST', 'join/', { invite: t.invite })
    ).json()) as TableInfo
    expect(joined).toEqual({
      id: t.id,
      name: 'Marlowe',
      role: 'player',
      gmName: 'Morgan',
      playing: 'camp1'
    })
    expect(await list(RAE)).toEqual([joined])
    expect(logic(t.id).roleOf(RAE.accountId)).toBe('player')
    expect((await call(KIT, 'POST', 'join/', { invite: 'nope-nope-nope-nope' })).status).toBe(404)
  })

  it('say what an invite is for before anybody takes a seat, signed in or not', async () => {
    const { call, open, list } = world()
    const t = await open()
    const read = async (who: Identity | null, invite = t.invite) =>
      call(who, 'GET', `join/${invite}/`)
    const seen = await read(null)
    expect(seen.status).toBe(200)
    expect(await seen.json()).toEqual({ name: t.name, gmName: t.gmName, joined: false })
    expect(await (await read(RAE)).json()).toMatchObject({ joined: false })
    expect(await list(RAE)).toEqual([])
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    expect(await (await read(RAE)).json()).toMatchObject({ joined: true })
    expect(await (await read(GM)).json()).toMatchObject({ joined: true })
    expect((await read(null, 'nope-nope-nope-nope')).status).toBe(404)
  })

  it('stop the old invite when the GM makes a new one, keeping who is seated', async () => {
    const { call, open, list } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    expect((await call(RAE, 'POST', `${t.id}/invite/`)).status).toBe(403)
    const fresh = (await (await call(GM, 'POST', `${t.id}/invite/`)).json()) as TableInfo
    expect(fresh.invite).not.toBe(t.invite)
    expect((await call(KIT, 'POST', 'join/', { invite: t.invite })).status).toBe(404)
    expect((await call(KIT, 'POST', 'join/', { invite: fresh.invite })).status).toBe(200)
    expect(await list(RAE)).toHaveLength(1)
  })

  it(`seat ${MAX_SEATS} players at most`, async () => {
    const { sql, call, open } = world()
    const t = await open()
    for (let i = 0; i < MAX_SEATS; i++) {
      sql.sqlite
        .query(
          'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
        )
        .run(`p${i}`, `d${i}`)
      const who = {
        accountId: `p${i}`,
        discordId: `d${i}`,
        name: `P${i}`,
        avatarUrl: null,
        admin: false
      }
      expect((await call(who, 'POST', 'join/', { invite: t.invite })).status).toBe(200)
    }
    expect((await call(RAE, 'POST', 'join/', { invite: t.invite })).status).toBe(409)
  })

  it('let a player leave, the GM remove a player, and the GM close the table', async () => {
    const { call, open, list, logic, closed } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    await call(KIT, 'POST', 'join/', { invite: t.invite })
    expect((await call(RAE, 'DELETE', `${t.id}/`)).status).toBe(204)
    expect(await list(RAE)).toEqual([])
    expect(logic(t.id).roleOf(RAE.accountId)).toBeNull()
    expect((await call(KIT, 'DELETE', `${t.id}/seats/${GM.accountId}/`)).status).toBe(403)
    expect((await call(GM, 'DELETE', `${t.id}/seats/${KIT.accountId}/`)).status).toBe(204)
    expect(await list(KIT)).toEqual([])
    expect((await call(GM, 'DELETE', `${t.id}/`)).status).toBe(204)
    expect(closed).toEqual([t.id])
    expect(await list(GM)).toEqual([])
  })

  it('keep a removal the GM made until the player follows the invite again', async () => {
    const { call, open, sql } = world()
    const t = await open()
    await call(KIT, 'POST', 'join/', { invite: t.invite })
    await call(GM, 'DELETE', `${t.id}/seats/${KIT.accountId}/`)
    const removals = () => sql.all('select id, person from kith_players_off')
    expect(await removals()).toEqual([{ id: t.id, person: KIT.discordId }])
    await call(KIT, 'POST', 'join/', { invite: t.invite })
    expect(await removals()).toEqual([])
    // Somebody who has no account here records nothing.
    expect((await call(GM, 'DELETE', `${t.id}/seats/nobody/`)).status).toBe(204)
    expect(await removals()).toEqual([])
  })

  it('open a socket only for the GM and seated players, as their own account', async () => {
    const { call, open, socket } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    expect(await (await socket(GM, t.id)).text()).toBe(GM.accountId)
    expect(await (await socket(RAE, t.id)).text()).toBe(RAE.accountId)
    expect((await socket(KIT, t.id)).status).toBe(403)
    expect((await socket(null, t.id)).status).toBe(403)
    expect((await socket(RAE, t.id, 'https://evil.example')).status).toBe(403)
  })

  it('go with an account that is deleted', async () => {
    const { sql, call, open, closed, rooms, logic } = world()
    const t = await open()
    const other = await open('camp2')
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    await giveUpTables({ sql, rooms: rooms, kith: undefined }, RAE)
    await forgetAccount(sql, RAE.accountId)
    expect(logic(t.id).roleOf(RAE.accountId)).toBeNull()
    await giveUpTables({ sql, rooms: rooms, kith: undefined }, GM)
    await forgetAccount(sql, GM.accountId)
    expect(closed.sort()).toEqual([t.id, other.id].sort())
  })

  it('are found again when their room did not hear they were handed on', async () => {
    const { sql, call, open, rooms, logic } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    const down: TableRooms = id => ({
      ...rooms(id),
      unseat: async () => Promise.reject(new Error('room down'))
    })
    await expect(giveUpTables({ sql, rooms: down, kith: undefined }, GM)).rejects.toThrow(
      'room down'
    )
    await giveUpTables({ sql, rooms: rooms, kith: undefined }, GM)
    expect(logic(t.id).roleOf(RAE.accountId)).toBe('gm')
    expect(logic(t.id).roleOf(GM.accountId)).toBeNull()
    expect(await sql.all('select owner_id from live_tables')).toEqual([{ owner_id: RAE.accountId }])
  })

  it('keep a player in the room while their seat could not go', async () => {
    const { sql, call, open, rooms, logic } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    const full: typeof sql = {
      ...sql,
      run: async (text, ...values) => {
        if (text.startsWith('delete from table_seats')) throw new Error('database down')
        return sql.run(text, ...values)
      }
    }
    const seat = { tableId: t.id, accountId: RAE.accountId }
    const later = Date.now() + 1
    await expect(leaveSeat(full, rooms, seat, later)).rejects.toThrow('database down')
    expect(logic(t.id).roleOf(RAE.accountId)).toBe('player')
    await leaveSeat(sql, rooms, seat, later)
    expect(logic(t.id).roleOf(RAE.accountId)).toBeNull()
  })

  it('close, and go to nobody, once their campaign was deleted', async () => {
    const { sql, call, open, closed, rooms } = world()
    const t = await open()
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    await sql.run(
      `insert into campaigns (account_id, id, body, updated_at, deleted_at)
       values ('acct-gm', 'camp1', '', 5, 6)`
    )
    await giveUpTables({ sql, rooms: rooms, kith: undefined }, GM)
    expect(closed).toEqual([t.id])
  })

  it('go to whoever has sat there longest when their GM’s account is deleted', async () => {
    const { sql, call, open, list, closed, rooms, logic } = world()
    const t = await open()
    await call(KIT, 'POST', 'join/', { invite: t.invite })
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    await sql.run("update table_seats set joined_at = 9 where account_id = 'acct-rae'")
    await sql.run(
      `insert into campaigns (account_id, id, body, updated_at)
       values ('acct-gm', 'camp1', '{"id":"camp1","notes":"The bridge is out"}', 5)`
    )
    await giveUpTables({ sql, rooms: rooms, kith: undefined }, GM)
    await forgetAccount(sql, GM.accountId)
    expect(closed).toEqual([])
    expect(logic(t.id).roleOf(RAE.accountId)).toBe('gm')
    expect(logic(t.id).roleOf(KIT.accountId)).toBe('player')
    expect(logic(t.id).roleOf(GM.accountId)).toBeNull()
    expect(await list(KIT)).toMatchObject([{ id: t.id }])
    expect(await sql.all('select account_id, body from campaigns')).toEqual([
      { account_id: RAE.accountId, body: '{"id":"camp1","notes":"The bridge is out"}' }
    ])
  })
})

describe('a deleted character', () => {
  const sheet = (id: string) => ({ id, version: 1, updatedAt: 1, name: id })
  const setUp = async () => {
    const w = world()
    const characters = (who: Identity, method: string, id: string) =>
      handleCharacters(
        new Request(`${ORIGIN}/api/characters/${id}/`, {
          method,
          headers: { origin: ORIGIN },
          body: method === 'PUT' ? JSON.stringify(sheet(id)) : undefined
        }),
        w.sql,
        async () => who,
        1000,
        undefined,
        w.rooms
      )
    const joined = async (campaignId: string, who: Identity, character: string) => {
      const { id, invite } = await w.open(campaignId)
      await w.call(who, 'POST', 'join/', { invite })
      await characters(who, 'PUT', character)
      w.logic(id).assign(who.accountId, sheet(character))
      return w.logic(id)
    }
    return { ...w, characters, joined }
  }

  it('comes off every campaign it is in, and its player keeps their seat', async () => {
    const { characters, joined } = await setUp()
    const one = await joined('camp1', RAE, 'ash-1')
    const two = await joined('camp2', RAE, 'ash-1')
    const suggest = { type: 'suggest', to: RAE.accountId, note: 'Mark a Stress' } as const
    expect(one.apply(GM.accountId, suggest)).toBe('changed')

    expect((await characters(RAE, 'DELETE', 'ash-1'))?.status).toBe(204)
    for (const room of [one, two]) {
      expect(room.roleOf(RAE.accountId)).toBe('player')
      expect(room.snapshot(GM.accountId)?.seats).toMatchObject([
        { accountId: RAE.accountId, name: 'Rae', character: null }
      ])
      expect(room.snapshot(GM.accountId)?.suggestions).toEqual([])
      expect(JSON.stringify(room.dump())).not.toContain('ash-1')
    }
  })

  it('leaves the character its player brought instead, and other players’ own', async () => {
    const { characters, joined } = await setUp()
    const mine = await joined('camp1', RAE, 'birch-2')
    const theirs = await joined('camp2', KIT, 'ash-1')
    await characters(RAE, 'PUT', 'ash-1')
    await characters(RAE, 'DELETE', 'ash-1')
    expect(mine.characterOf(RAE.accountId)).toBe('birch-2')
    expect(theirs.characterOf(KIT.accountId)).toBe('ash-1')
  })

  it('is not marked deleted while a room can’t be reached, so the delete is sent again', async () => {
    const { characters, joined, rooms, sql } = await setUp()
    const room = await joined('camp1', RAE, 'ash-1')
    const down: TableRooms = id => ({
      ...rooms(id),
      dropCharacter: async () => {
        throw new Error('away')
      }
    })
    const failing = handleCharacters(
      new Request(`${ORIGIN}/api/characters/ash-1/`, {
        method: 'DELETE',
        headers: { origin: ORIGIN }
      }),
      sql,
      async () => RAE,
      1000,
      undefined,
      down
    )
    await expect(failing).rejects.toThrow('away')
    expect(room.characterOf(RAE.accountId)).toBe('ash-1')
    const kept = 'select id from characters where deleted_at is null'
    expect(await sql.all(kept)).toEqual([{ id: 'ash-1' }])
    await characters(RAE, 'DELETE', 'ash-1')
    expect(await sql.all(kept)).toEqual([])
    expect(room.characterOf(RAE.accountId)).toBeNull()
  })
})

describe('a table room', () => {
  const opened = () => {
    const room = new TableLogic(roomSql())
    room.open({
      id: 't1',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'Marlowe',
      fear: 0,
      countdowns: []
    })
    room.seat({ accountId: 'rae', name: 'Rae' }, 1)
    return room
  }
  const character = { id: 'c1', version: 1, name: 'Ash', play: { hp: 1 } }

  it('counts the sessions the GM starts; a player cannot start one', () => {
    const room = opened()
    expect(room.snapshot('rae')?.session).toBe(0)
    expect(room.apply('gm', { type: 'session' }, 0)).toBe('changed')
    expect(room.apply('rae', { type: 'session' }, 0)).toBe('refused')
    expect(room.apply('gm', { type: 'session' }, SESSION_AGAIN_MS)).toBe('changed')
    expect(room.snapshot('rae')?.session).toBe(2)
  })

  it('takes a double press as one session, posted once', () => {
    const room = opened()
    const now = 1_000_000
    expect(room.takeMoments('gm', { type: 'session' }, now)).toHaveLength(1)
    expect(room.apply('gm', { type: 'session' }, now)).toBe('changed')
    expect(room.takeMoments('gm', { type: 'session' }, now + 300)).toEqual([])
    expect(room.apply('gm', { type: 'session' }, now + 300)).toBe('ignored')
    expect(room.snapshot('rae')?.session).toBe(1)
  })

  it('keeps the newer copy of a character when an old device sends its own', () => {
    const room = opened()
    const held = () => room.snapshot('gm')?.seats[0]?.character
    const at = (updatedAt: number, hp: number, id = 'c1') => ({
      ...character,
      id,
      updatedAt,
      play: { hp }
    })
    expect(room.apply('rae', { type: 'character', character: at(20, 5) })).toBe('changed')
    expect(room.apply('rae', { type: 'character', character: at(10, 0) })).toBe('ignored')
    expect(held()).toMatchObject({ play: { hp: 5 } })
    // Another character, or none, is the player's choice whenever it was saved.
    expect(room.apply('rae', { type: 'character', character: at(5, 1, 'c2') })).toBe('changed')
    expect(room.apply('rae', { type: 'character', character: null })).toBe('changed')
    expect(held()).toBeNull()
  })

  it('takes the Fear the bot gave, once the GM has opened it', () => {
    expect(new TableLogic(roomSql()).addFear(3)).toBe(false)
    const room = opened()
    const fear = () => room.snapshot('rae')?.fear
    const start = fear() ?? 0
    expect(room.addFear(1)).toBe(true)
    expect(fear()).toBe(start + 1)
    room.addFear(40)
    expect(fear()).toBe(12)
  })

  it('takes Kith.town’s new name while it is open', () => {
    const room = opened()
    expect(room.rename('Iron Coast')).toBe(true)
    expect(room.rename('Iron Coast')).toBe(false)
    expect(room.snapshot('gm')?.name).toBe('Iron Coast')
    room.apply('gm', { type: 'name', name: 'Iron Coast ' })
    expect(room.rename('Iron Coast')).toBe(false)
    // Opened again from a page or a row that still has the old one.
    room.open({
      id: 't',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'Old',
      fear: 0,
      countdowns: []
    })
    expect(room.snapshot('gm')?.name.trim()).toBe('Iron Coast')
    expect(new TableLogic(roomSql()).rename('Nobody’s')).toBe(false)
  })

  it('lets the GM set the name, Fear and countdowns, and nobody else', () => {
    const room = opened()
    expect(room.apply('gm', { type: 'fear', fear: 5 })).toBe('changed')
    expect(room.apply('rae', { type: 'fear', fear: 0 })).toBe('refused')
    expect(room.apply('gm', { type: 'countdowns', countdowns: [clock] })).toBe('changed')
    expect(room.apply('stranger', { type: 'name', name: 'x' })).toBe('refused')
    const snap = room.snapshot('rae')
    expect(snap?.fear).toBe(5)
    expect(snap?.countdowns).toEqual([clock])
    expect(snap?.you).toEqual({ accountId: 'rae', role: 'player' })
  })

  it('lets a player bring their own character, and only theirs', () => {
    const room = opened()
    expect(room.apply('gm', { type: 'character', character })).toBe('refused')
    expect(room.apply('rae', { type: 'character', character })).toBe('changed')
    expect(room.snapshot('gm')?.seats).toEqual([{ accountId: 'rae', name: 'Rae', character }])
    room.unseat('rae')
    expect(room.snapshot('rae')).toBeNull()
    expect(room.snapshot('gm')?.seats).toEqual([])
  })

  it('lets the GM suggest changes that only the owner sees and settles', () => {
    const room = opened()
    room.seat({ accountId: 'bo', name: 'Bo' }, 2)
    const ids = ['s1', 's2', 's3']
    const next = () => ids.shift() ?? 'sx'
    const suggestion = {
      type: 'suggest',
      to: 'rae',
      marks: { hp: 2 },
      note: 'The ogre hits'
    } as const
    expect(room.apply('rae', suggestion, 5, next)).toBe('refused')
    expect(room.apply('gm', { ...suggestion, to: 'stranger' }, 5, next)).toBe('refused')
    expect(room.apply('gm', suggestion, 5, next)).toBe('changed')
    expect(room.apply('gm', { type: 'suggest', to: 'bo', conditions: [] }, 6, next)).toBe('changed')
    expect(room.snapshot('rae')?.suggestions).toEqual([
      { id: 's1', to: 'rae', at: 5, marks: { hp: 2 }, note: 'The ogre hits' }
    ])
    expect(room.snapshot('gm')?.suggestions.map(x => x.id)).toEqual(['s1', 's2'])
    // Bo cannot settle Rae's; Rae can; the GM can withdraw Bo's.
    expect(room.apply('bo', { type: 'resolve', id: 's1' })).toBe('refused')
    expect(room.apply('rae', { type: 'resolve', id: 's1' })).toBe('changed')
    expect(room.apply('gm', { type: 'resolve', id: 's2' })).toBe('changed')
    expect(room.apply('gm', { type: 'resolve', id: 's2' })).toBe('refused')
    expect(room.snapshot('gm')?.suggestions).toEqual([])
  })

  it('drops a player’s suggestions when they leave', () => {
    const room = opened()
    room.apply('gm', { type: 'suggest', to: 'rae', note: 'Mark a Stress' }, 1, () => 's1')
    room.unseat('rae')
    room.seat({ accountId: 'rae', name: 'Rae' }, 2)
    expect(room.snapshot('rae')?.suggestions).toEqual([])
  })

  it('caps the suggestions waiting for one player', () => {
    const room = opened()
    let n = 0
    const next = () => `s${n++}`
    for (let i = 0; i < MAX_SUGGESTIONS; i++)
      expect(room.apply('gm', { type: 'suggest', to: 'rae', note: 'x' }, i, next)).toBe('changed')
    expect(room.apply('gm', { type: 'suggest', to: 'rae', note: 'x' }, 99, next)).toBe('refused')
  })

  it('takes the campaign rules from the GM only, and shows them to everyone', () => {
    const room = opened()
    expect(room.snapshot('rae')?.rules).toEqual({ on: [], homebrew: [] })
    const rules = { on: ['grimdark.scars'], homebrew: [] }
    expect(room.apply('rae', { type: 'rules', rules })).toBe('refused')
    expect(room.apply('gm', { type: 'rules', rules })).toBe('changed')
    expect(room.snapshot('rae')?.rules).toEqual(rules)
  })

  it('keeps nothing once wiped, and migrates a room once', () => {
    const sql = roomSql()
    const room = new TableLogic(sql)
    room.open({ id: 't', gm: { accountId: 'gm', name: 'M' }, name: '', fear: 1, countdowns: [] })
    new TableLogic(sql)
    expect(room.isOpen()).toBe(true)
    room.wipe()
    expect(room.isOpen()).toBe(false)
    expect(room.snapshot('gm')).toBeNull()
  })
})

describe('what a socket may say', () => {
  const read = (x: unknown) => readClientMessage(JSON.stringify(x))
  it('takes rules, keeping only known SRD rules', () => {
    expect(
      read({ type: 'rules', rules: { on: ['grimdark.scars', 'nope'], homebrew: 'x' } })
    ).toEqual({ type: 'rules', rules: { on: ['grimdark.scars'], homebrew: [] } })
  })
  it('takes Fear 0 to 12 only', () => {
    expect(read({ type: 'fear', fear: 12 })).toEqual({ type: 'fear', fear: 12 })
    expect(read({ type: 'fear', fear: 13 })).toBeNull()
    expect(read({ type: 'fear', fear: 1.5 })).toBeNull()
  })
  it('takes countdowns in their shape, and nothing else', () => {
    expect(read({ type: 'countdowns', countdowns: [clock] })).toEqual({
      type: 'countdowns',
      countdowns: [clock]
    })
    expect(read({ type: 'countdowns', countdowns: [{ ...clock, kind: 'evil' }] })).toBeNull()
    expect(read({ type: 'other' })).toBeNull()
    expect(readClientMessage('{')).toBeNull()
  })
  it('takes a character body in the Builder’s shape, under the size limit', () => {
    expect(read({ type: 'character', character: null })).toEqual({
      type: 'character',
      character: null
    })
    expect(read({ type: 'character', character: { id: 'x' } })).toBeNull()
    const big = { id: 'x', version: 1, play: {}, notes: 'x'.repeat(70_000) }
    expect(read({ type: 'character', character: big })).toBeNull()
  })
  it('takes a suggestion with known marks and conditions and a note', () => {
    expect(
      read({
        type: 'suggest',
        to: 'rae',
        marks: { hp: 3, stress: 1 },
        conditions: ['Vulnerable', 'Hidden'],
        note: '  Mark it  '
      })
    ).toEqual({
      type: 'suggest',
      to: 'rae',
      marks: { hp: 3, stress: 1 },
      conditions: ['Hidden', 'Vulnerable'],
      note: 'Mark it'
    })
    expect(read({ type: 'suggest', to: 'rae', conditions: [] })).toEqual({
      type: 'suggest',
      to: 'rae',
      conditions: []
    })
    expect(read({ type: 'suggest', to: 'rae' })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', note: '   ' })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', marks: { gold: 3 } })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', marks: { hp: -1 } })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', conditions: ['Asleep'] })).toBeNull()
    expect(read({ type: 'resolve', id: 's1' })).toEqual({ type: 'resolve', id: 's1' })
  })
  it('takes a suggested project countdown, and refuses one out of bounds', () => {
    const p = { id: 'p1', name: 'Mend the bridge', start: 6, value: 4, roll: true }
    expect(read({ type: 'suggest', to: 'rae', projects: [p] })).toEqual({
      type: 'suggest',
      to: 'rae',
      projects: [p]
    })
    expect(read({ type: 'suggest', to: 'rae', projects: [] })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', projects: [{ ...p, value: 7 }] })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', projects: [{ ...p, start: 0 }] })).toBeNull()
    expect(read({ type: 'suggest', to: 'rae', projects: [{ ...p, roll: 'yes' }] })).toBeNull()
    expect(read({ type: 'resolve' })).toBeNull()
  })
})

describe('a character brought to a seat', () => {
  it('is refused by the room for anyone not seated', () => {
    const l = new TableLogic(roomSql())
    l.open({
      id: 't',
      gm: { accountId: GM.accountId, name: 'Morgan' },
      name: '',
      fear: 0,
      countdowns: []
    })
    expect(l.assign(RAE.accountId, { id: 'x' })).toBe(false)
    expect(l.assign(GM.accountId, { id: 'x' })).toBe(false)
  })
})

describe('a table set up in the database alone', () => {
  it('opens its room at the first socket, with its seats, and leaves an open room alone', async () => {
    const { sql, socket, logic } = world()
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
         values ('tablenad1', ?, 'camp9', 'invite-nor-any-drop-1', 'Nor Any Drop', 'Morgan', 0)`
      )
      .run(GM.accountId)
    sql.sqlite
      .query("insert into table_seats (table_id, account_id, joined_at) values ('tablenad1', ?, 1)")
      .run(RAE.accountId)
    expect(logic('tablenad1').isOpen()).toBe(false)
    await socket(RAE, 'tablenad1')
    const snap = logic('tablenad1').snapshot(GM.accountId)
    expect(snap?.name).toBe('Nor Any Drop')
    expect(snap?.seats.map(s => s.accountId)).toEqual([RAE.accountId])
    logic('tablenad1').apply(GM.accountId, { type: 'fear', fear: 5 })
    await socket(GM, 'tablenad1')
    expect(logic('tablenad1').snapshot(GM.accountId)?.fear).toBe(5)
  })
})
