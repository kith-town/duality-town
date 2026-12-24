import { describe, expect, it } from 'bun:test'
import type { RelayBinding } from 'kithtown/bot/relay'
import { fakeKith } from 'kithtown/client/testing'
import type { StopPressed } from '../../table/protocol'
import { stopSaid } from '../../table/stop'
import type { Identity } from '../auth/index'
import { linked, STOP_FAILED, stopped } from '../stop'
import { stopByBot } from '../stopByBot'
import { TableLogic } from '../table/room'
import { handleTables, type TableInfo, type TableRooms } from '../tables'
import { roomSql, testSql } from './db'
import * as kithed from './kithed'

/** The stop sign (`../stop.ts`): the screens, Kith.town or the bot, and who learns what. */

const ORIGIN = 'https://duality.town'
const who = (n: string, discordId: string): Identity => ({
  accountId: `acct-${n}`,
  discordId,
  name: n,
  avatarUrl: null,
  admin: false
})
const GM = who('gm', '1')
const RAE = who('rae', '2')
const KIT = who('kit', '3')
const LEE = who('lee', '4')
const MINUTE = 60_000

type Pressed = { stop: StopPressed }

async function world() {
  const kith = fakeKith()
  const sql = testSql()
  for (const w of [GM, RAE, KIT, LEE])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(w.accountId, w.discordId)
  const room = new TableLogic(roomSql())
  const now = {
    at: 10 * MINUTE,
    roomUp: true,
    turns: true,
    bound: true,
    bot: 'up' as 'up' | 'refused' | 'silent',
    stopBody: null as object | null
  }
  let presses = 0
  const posts: { path: string; channelId: string }[] = []
  const rooms: TableRooms = () =>
    new Proxy({} as ReturnType<TableRooms>, {
      get: (_, name) => {
        if (!now.roomUp) return async () => Promise.reject(new Error('room down'))
        if (name === 'open')
          return async (init: Parameters<TableLogic['open']>[0]) => room.open(init)
        if (name === 'seat')
          return async (p: Parameters<TableLogic['seat']>[0]) => room.seat(p, now.at)
        if (name === 'stop')
          return async (p: Parameters<TableLogic['stop']>[0]) =>
            room.stop(p, `here-${++presses}`, now.at)
        if (name === 'stopTaken')
          return async (id: string, kithId: string) => room.stopTaken(id, kithId)
        if (name === 'stopTurn')
          return async (at: number) =>
            now.turns ? room.stopTurn(at, now.at) : Promise.reject(new Error('room down'))
        if (name === 'stopTold')
          return async (...how: Parameters<TableLogic['stopTold']>) => room.stopTold(...how)
        if (name === 'stopPosted')
          return async (...how: Parameters<TableLogic['stopPosted']>) => room.stopPosted(...how)
        if (name === 'hearStop')
          return async (told: Parameters<TableLogic['hearStop']>[0]) => room.hearStop(told, now.at)
        if (name === 'keep')
          return async (k: Parameters<TableLogic['keep']>[0]) => room.keep(k, now.at)
        if (name === 'unseat') return async (a: string) => room.unseat(a)
        if (name === 'liftStop') return async (a: string, at: number) => room.liftStop(a, at)
        return async () => undefined
      }
    })
  const bot = {
    fetch: async (url: string, init: { body: string }) => {
      posts.push({ path: new URL(url).pathname, channelId: JSON.parse(init.body).channelId })
      return Response.json(
        now.bot === 'up'
          ? { ok: true, messageId: '9' }
          : {
              ok: false,
              status: now.bot === 'refused' ? 403 : null,
              message: now.bot === 'refused' ? 'no' : 'it may still arrive'
            }
      )
    }
  } as unknown as RelayBinding
  const kithBinding: typeof kith.binding = {
    fetch: async request =>
      now.stopBody && new URL(request.url).pathname.endsWith('/stop')
        ? Response.json(now.stopBody)
        : kith.binding.fetch(request)
  }
  const call = async (as: Identity, method: string, path: string, body?: unknown) => {
    const res = await handleTables(
      new Request(`${ORIGIN}/api/tables/${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      sql,
      async () => as,
      rooms,
      now.at,
      now.bound ? kithBinding : undefined,
      undefined,
      bot
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const t = (await (
    await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
  ).json()) as TableInfo
  for (const p of [RAE, KIT]) await call(p, 'POST', 'join/', { invite: t.invite })
  const press = async (as: Identity) => {
    const res = await call(as, 'POST', `${t.id}/stop/`)
    return { status: res.status, body: (await res.json()) as Pressed & { errorMessage?: string } }
  }
  const bind = () =>
    sql.sqlite
      .query(
        `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
         values ('77', '7', ?, 'camp1', 0)`
      )
      .run(GM.accountId)
  const link = async () => {
    await kithed.link(sql, rooms, kith, t.id, { name: 'Marlowe' })
    posts.length = 0
  }
  const seen = (as: Identity) => room.snapshot(as.accountId, new Set())?.stop
  /** Kith.town's word of what is up there: each press by whom, and the GM its name is for. */
  const hear = (rev: number, up: { id: string; by: Identity; gm: Identity | null }[]) => {
    const person = (p: Identity) => ({ discordId: p.discordId })
    return stopped(sql, rooms, {
      kithCampaignId: 'c1',
      rev,
      up: up.map(({ id, by, gm }) => ({
        id,
        person: person(by),
        name: by.name,
        gm: gm && person(gm)
      }))
    })
  }
  /** A second campaign, with nobody at it but its GM. */
  const another = (as: Identity, name: string) =>
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, created_at)
         values (?1, ?2, 'other', ?1, ?3, 0)`
      )
      .run(`table-${name}`, as.accountId, name)
  /** The press as Discord's `/duality x-card` makes it. */
  const fromBot = (keep?: (work: Promise<unknown>) => void) =>
    stopByBot(sql, rooms, now.bound ? kithBinding : undefined, bot, keep)
  return { call, t, kith, room, now, posts, press, bind, link, seen, sql, hear, fromBot, another }
}

describe('the X-Card from Discord', () => {
  const ANYWHERE = { table: null, channelIds: [], within: 1000 }

  it('pauses their only campaign, as the button on the site does', async () => {
    const { fromBot, t, press, seen, link, kith } = await world()
    await link()
    expect(await fromBot().stopTables(RAE.accountId)).toEqual([{ id: t.id, name: 'Marlowe' }])
    const answer = await fromBot().pressStop(RAE, ANYWHERE)
    expect(answer).toMatchObject({
      up: { id: t.id, name: 'Marlowe', at: 10 * MINUTE, runs: false }
    })
    expect(seen(KIT)).toEqual({ at: 10 * MINUTE, mine: false, mayLift: false })
    expect(seen(GM)).toMatchObject({ by: 'rae' })
    expect(kith.state.stops).toEqual([RAE.discordId])
    expect((await press(KIT)).status).toBe(200)
  })

  it('comes down for whoever may, and only for them', async () => {
    const { fromBot, t, seen } = await world()
    await fromBot().pressStop(RAE, ANYWHERE)
    expect(await fromBot().liftStop(KIT, t.id, 10 * MINUTE)).toBe(false)
    expect(await fromBot().liftStop(LEE, t.id, 10 * MINUTE)).toBe(false)
    expect(seen(KIT)).not.toBeNull()
    expect(await fromBot().liftStop(RAE, t.id, 10 * MINUTE)).toBe(true)
    expect(seen(KIT)).toBeNull()
  })

  it('is nobody’s who isn’t in the campaign, even in its channel', async () => {
    const { fromBot, t, bind, seen } = await world()
    bind()
    expect(await fromBot().pressStop(LEE, { table: t.id, channelIds: [], within: 1000 })).toEqual({
      no: 'not-yours'
    })
    expect(
      await fromBot().pressStop(LEE, { table: null, channelIds: ['77'], within: 1000 })
    ).toEqual({
      no: 'none'
    })
    expect(seen(GM)).toBeNull()
  })

  it('takes the channel’s campaign, a thread’s by its channel, and asks where it can’t tell', async () => {
    const { fromBot, t, bind, another, seen } = await world()
    bind()
    another(RAE, 'Other')
    const asked = await fromBot().pressStop(RAE, ANYWHERE)
    expect('pick' in asked && asked.pick.map(({ name }) => name)).toEqual(['Marlowe', 'Other'])
    expect(seen(GM)).toBeNull()
    const here = await fromBot().pressStop(RAE, {
      table: null,
      channelIds: ['thread', '77'],
      within: 1000
    })
    expect(here).toMatchObject({ up: { id: t.id } })
    // Typed rather than picked, a name is enough.
    expect(
      await fromBot().pressStop(RAE, { table: ' marlowe', channelIds: [], within: 1000 })
    ).toMatchObject({
      up: { id: t.id }
    })
  })

  it('asks where two campaigns have the name typed', async () => {
    const { fromBot, another, seen } = await world()
    another(RAE, 'Marlowe')
    expect(
      await fromBot().pressStop(RAE, { table: 'marlowe', channelIds: [], within: 1000 })
    ).toMatchObject({
      pick: [{ name: 'Marlowe' }, { name: 'Marlowe' }]
    })
    expect(seen(GM)).toBeNull()
  })

  it('asks first in the channel of a campaign they aren’t in', async () => {
    const { fromBot, bind, another, seen } = await world()
    bind()
    another(LEE, 'Lee’s')
    expect(
      await fromBot().pressStop(LEE, { table: null, channelIds: ['77'], within: 1000 })
    ).toMatchObject({
      pick: [{ name: 'Lee’s' }]
    })
    expect(seen(GM)).toBeNull()
  })

  it('says it is up in time, however long its alert takes', async () => {
    const { fromBot, link, kith, seen } = await world()
    await link()
    const quick = kith.binding.fetch
    kith.binding.fetch = async request => {
      await new Promise(done => setTimeout(done, 600))
      return quick(request)
    }
    const kept: Promise<unknown>[] = []
    const answer = await fromBot(work => kept.push(work)).pressStop(RAE, {
      ...ANYWHERE,
      within: 200
    })
    expect(answer).toMatchObject({ up: { at: 10 * MINUTE, posted: false, sending: true } })
    expect(seen(KIT)).not.toBeNull()
    await Promise.all(kept)
    expect(kith.state.stops).toEqual([RAE.discordId])
  })

  it('says so when nothing worked', async () => {
    const { fromBot, now } = await world()
    now.roomUp = false
    expect(await fromBot().pressStop(RAE, ANYWHERE)).toEqual({ no: 'failed' })
  })
})

describe('the stop sign at a table', () => {
  it('shows on every screen and names the presser to the GM alone', async () => {
    const { press, seen } = await world()
    expect((await press(RAE)).body.stop).toEqual({
      at: expect.any(Number),
      posted: false,
      unconfirmed: false,
      trying: false
    })
    expect(seen(RAE)).toEqual({ at: 10 * MINUTE, mine: true, mayLift: true })
    expect(seen(KIT)).toEqual({ at: 10 * MINUTE, mine: false, mayLift: false })
    expect(seen(GM)).toEqual({ at: 10 * MINUTE, mine: false, mayLift: true, by: 'rae' })
  })

  it('comes down for whoever pressed it or the GM, and for nobody else', async () => {
    const { call, t, press, seen } = await world()
    await press(RAE)
    expect((await call(KIT, 'DELETE', `${t.id}/stop/?at=${10 * MINUTE}`)).status).toBe(403)
    expect(seen(KIT)).not.toBeNull()
    expect((await call(RAE, 'DELETE', `${t.id}/stop/?at=${10 * MINUTE}`)).status).toBe(204)
    expect(seen(KIT)).toBeNull()
    await press(RAE)
    expect((await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)).status).toBe(204)
    expect(seen(GM)).toBeNull()
  })

  it('is everybody’s who pressed it: the GM reads each name, and alone resumes play', async () => {
    const { call, t, press, room, seen } = await world()
    await press(RAE)
    await press(KIT)
    expect(seen(GM)).toMatchObject({ by: 'rae and kit', mayLift: true })
    expect(seen(RAE)).toMatchObject({ mine: true, mayLift: false })
    expect(seen(KIT)).toMatchObject({ mine: true, mayLift: false })
    const at = seen(GM)?.at
    // Shared once, shared for good, whoever leaves.
    room.unseat(KIT.accountId)
    expect(seen(GM)).toMatchObject({ by: 'rae' })
    expect((await call(RAE, 'DELETE', `${t.id}/stop/?at=${at}`)).status).toBe(403)
    expect((await call(GM, 'DELETE', `${t.id}/stop/?at=${at}`)).status).toBe(204)
  })

  it('resumes only the pause that was on screen', async () => {
    const { call, t, press, seen } = await world()
    await press(RAE)
    expect((await call(GM, 'DELETE', `${t.id}/stop/?at=1`)).status).toBe(204)
    expect(seen(KIT)).not.toBeNull()
  })

  it('forgets who pressed it when they leave, and stays up', async () => {
    const { call, t, press, seen } = await world()
    await press(RAE)
    expect((await call(RAE, 'DELETE', `${t.id}/`)).status).toBe(204)
    expect(seen(GM)).toEqual({ at: 10 * MINUTE, mine: false, mayLift: true })
  })

  it('keeps nothing of a press once its table is closed or its presser gone', () => {
    const sql = roomSql()
    const kept = () => JSON.stringify(sql.exec('select * from meta'))
    const table = new TableLogic(sql)
    table.open({
      id: 't',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'The Vale',
      fear: 0,
      countdowns: []
    })
    table.seat({ accountId: 'rae', name: 'Rae' }, 0)
    table.stop({ accountId: 'rae', name: 'Rae' }, 'p1', 1)
    table.stopTaken('p1', 'k1')
    expect(kept()).toContain('rae')
    table.unseat('rae')
    expect(kept()).not.toContain('rae')
    table.stopTaken('p1', 'k1')
    expect(kept()).not.toContain('rae')
    table.wipe()
    table.stopTaken('p1', 'k1')
    expect(kept()).not.toContain('rae')
  })

  it('keeps a newer pause’s post when an older one’s answer comes in late', () => {
    const table = new TableLogic(roomSql())
    table.open({
      id: 't',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'V',
      fear: 0,
      countdowns: []
    })
    const gm = { accountId: 'gm', name: 'Morgan' }
    const first = table.stop(gm, 'p1', 1)?.at ?? 0
    expect(table.stopTurn(first, 1)).toBe('go')
    table.liftStop('gm', first)
    const second = table.stop(gm, 'p2', 2 * MINUTE)?.at ?? 0
    expect(table.stopTurn(second, 2 * MINUTE)).toBe('go')
    // Never confirmed by Discord, it is tried again, once a minute.
    table.stopPosted(second, 'unsure')
    expect(table.stopTurn(second, 2 * MINUTE + 1)).toBe('unsure')
    expect(table.stopTurn(second, 3 * MINUTE)).toBe('go')
    table.stopPosted(second, 'sent')
    table.stopPosted(first, 'no')
    expect(table.stopTurn(second, 2 * MINUTE)).toBe('sent')
    table.liftStop('gm', second)
    // Kith.town's own post of one pause never holds the bot from the next.
    const third = table.stop(gm, 'p3', 9 * MINUTE)?.at ?? 0
    table.stopTold(third, 'unsure')
    expect(table.stopTurn(third, 9 * MINUTE)).toBe('unsure')
    table.stopTold(third, 'sent')
    table.stopTold(third, 'unsure')
    expect(table.stopTurn(third, 9 * MINUTE)).toBe('sent')
    table.liftStop('gm', third)
    const fourth = table.stop(gm, 'p4', 9 * MINUTE + 1)?.at ?? 0
    expect(table.stopTurn(fourth, 9 * MINUTE + 1)).toBe('go')
  })

  it.each([false, true])('stays up for a room that kept it the older way (shared: %p)', shared => {
    const sql = roomSql()
    const table = new TableLogic(sql)
    table.open({
      id: 't',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'V',
      fear: 0,
      countdowns: []
    })
    table.seat({ accountId: 'rae', name: 'Rae' }, 0)
    sql.exec(
      'insert into meta (key, value) values (?, ?)',
      'stop',
      JSON.stringify({ at: 5, by: [{ accountId: 'rae', name: 'Rae' }], shared })
    )
    expect(table.snapshot('gm', new Set())?.stop).toEqual({
      at: 5,
      mine: false,
      mayLift: true,
      by: 'Rae'
    })
    if (shared) expect(table.liftStop('rae', 5)).toBeNull()
    // Shared with somebody who has left since, it is the GM's to take down.
    expect(table.liftStop(shared ? 'gm' : 'rae', 5)?.length).toBe(shared ? 2 : 1)
    expect(table.snapshot('gm', new Set())?.stop).toBeNull()
  })

  it('is left out of the nightly backup, name and all', async () => {
    const { room, press } = await world()
    await press(RAE)
    const { meta } = room.dump().tables
    expect(meta?.map(row => row.key)).toContain('gm')
    expect(JSON.stringify(meta)).not.toContain('rae')
  })

  it('is the table’s own: anyone else is told there is no such table', async () => {
    const { press, seen } = await world()
    expect((await press(LEE)).status).toBe(404)
    expect(seen(GM)).toBeNull()
  })
})

describe('the stop sign in Discord', () => {
  it('goes through this site’s bot when the table is not on Kith.town, once a pause', async () => {
    const { call, t, bind, press, posts, now, seen } = await world()
    bind()
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: true })
    expect(posts).toEqual([{ path: '/relay/post-stop', channelId: '77' }])
    await press(KIT)
    expect(posts).toHaveLength(1)
    now.at += MINUTE
    now.bot = 'refused'
    expect((await press(KIT)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
    now.bot = 'up'
    await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    await press(KIT)
    expect(posts).toHaveLength(2)
  })

  it('is Kith.town’s to post when the table is on it, as whoever pressed it', async () => {
    const { link, press, posts, kith } = await world()
    await link()
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: true })
    expect(kith.state.stops).toEqual(['2'])
    expect(posts).toEqual([])
  })

  it('is posted by the bot even when the room gives it no turn', async () => {
    const { bind, press, posts, now } = await world()
    bind()
    now.turns = false
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
  })

  it('is posted once a pause, whichever of the two posted it', async () => {
    const { link, bind, press, posts, kith } = await world()
    bind()
    await link()
    await press(RAE)
    kith.state.up = false
    expect((await press(KIT)).body.stop).toMatchObject({ posted: true })
    expect(posts).toEqual([])
  })

  it('tries the bot again at once after a post that failed', async () => {
    const { bind, press, posts, now } = await world()
    bind()
    now.bot = 'refused'
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: false })
    now.bot = 'up'
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: true })
    expect(posts).toHaveLength(2)
  })

  it('keeps its turn after a post that may have gone up', async () => {
    const { bind, press, posts, now } = await world()
    bind()
    now.bot = 'silent'
    expect((await press(RAE)).body.stop).toMatchObject({ posted: false, unconfirmed: true })
    expect((await press(KIT)).body.stop).toMatchObject({ posted: false, unconfirmed: true })
    expect(posts).toHaveLength(1)
  })

  it('never says a new pause was posted when only the last one was', async () => {
    const { call, t, bind, press, posts, seen } = await world()
    bind()
    await press(RAE)
    await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    for (const _ of [1, 2])
      expect((await press(KIT)).body.stop).toMatchObject({ posted: false, unconfirmed: false })
    expect(posts).toHaveLength(1)
  })

  it('leaves it to Kith.town while it keeps trying, unless it has no channel to try', async () => {
    const { link, press, posts, now } = await world()
    await link()
    now.stopBody = { id: 'p1', channel: true, posted: false, unconfirmed: false, postGaveUp: false }
    expect((await press(RAE)).body.stop).toMatchObject({ posted: false, trying: true })
    expect(posts).toEqual([])
    now.stopBody = { ...now.stopBody, id: 'p2', channel: false }
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true, trying: false })
    expect(posts).toHaveLength(1)
  })

  it('reaches the channel bound here when Kith.town has none for the table', async () => {
    const { link, press, posts, kith } = await world()
    kith.state.channel = false
    await link()
    await press(RAE)
    expect(posts).toEqual([])
    const other = await world()
    other.kith.state.channel = false
    await other.link()
    other.bind()
    expect((await other.press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(other.posts).toEqual([{ path: '/relay/post-stop', channelId: '77' }])
  })

  it('goes through this site’s bot when Kith.town can’t be reached', async () => {
    const { call, t, link, press, posts, kith, now, seen } = await world()
    await link()
    kith.state.up = false
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: true })
    expect(posts).toHaveLength(1)
    now.bound = false
    now.at += MINUTE
    await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    expect((await press(RAE)).body.stop).toMatchObject({ at: expect.any(Number), posted: true })
    expect(posts).toHaveLength(2)
  })

  it('still reaches Discord with the screens out of reach, and owns up when nothing did', async () => {
    const { bind, press, posts, now, sql } = await world()
    bind()
    now.roomUp = false
    expect((await press(RAE)).body.stop).toMatchObject({ at: null, posted: true })
    expect(posts).toHaveLength(1)
    sql.sqlite.query('delete from discord_channels').run()
    const none = await press(RAE)
    expect(none.status).toBe(503)
    expect(none.body.errorMessage).toBe(STOP_FAILED)
  })
})

describe('the stop sign on Kith.town', () => {
  it('is told there of each press, and of its lift', async () => {
    const { call, t, link, press, kith, seen } = await world()
    await link()
    await press(RAE)
    expect([...kith.state.stopsUp]).toEqual([['here-1', RAE.discordId]])
    await call(RAE, 'DELETE', `${t.id}/stop/?at=${seen(RAE)?.at}`)
    expect(kith.state.stopsUp.size).toBe(0)
  })

  it('goes up on every screen here when it is pressed there, naming nobody but to the GM told', async () => {
    const { link, hear, seen } = await world()
    await link()
    expect(await hear(1, [{ id: 'k1', by: RAE, gm: GM }])).toEqual({ ok: true, lifted: [] })
    expect(seen(GM)).toMatchObject({ by: 'rae', mayLift: true })
    expect(seen(RAE)).toMatchObject({ mine: true, mayLift: true })
    expect(seen(KIT)).toEqual({ at: 10 * MINUTE, mine: false, mayLift: false })
    // Pressed under another GM: this one isn't told whose it was.
    await hear(2, [{ id: 'k2', by: KIT, gm: LEE }])
    expect(seen(GM)).not.toHaveProperty('by')
  })

  it('comes down here when it does there', async () => {
    const { link, press, hear, seen } = await world()
    await link()
    await press(RAE)
    await hear(1, [])
    expect(seen(GM)).toBeNull()
  })

  it('stays up through a word of Kith.town’s that never had the press', async () => {
    const { link, press, hear, kith, seen } = await world()
    await link()
    kith.state.up = false
    await press(RAE)
    await hear(1, [])
    expect(seen(GM)).not.toBeNull()
  })

  it('tells Kith.town of a lift it missed', async () => {
    const { call, t, link, press, hear, kith, seen } = await world()
    await link()
    await press(RAE)
    kith.state.up = false
    await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    expect(await hear(1, [{ id: 'here-1', by: RAE, gm: GM }])).toEqual({
      ok: true,
      lifted: ['here-1']
    })
    expect(seen(GM)).toBeNull()
  })

  it('says which campaigns are played here, and refuses what is no stop sign', async () => {
    const { link, sql, hear } = await world()
    expect(await linked(sql, { kithCampaignId: 'c1' })).toBe(false)
    await link()
    expect(await linked(sql, { kithCampaignId: 'c1' })).toBe(true)
    expect(await linked(sql, { kithCampaignId: 'c2' })).toBe(false)
    expect(await linked(sql, null)).toBe(false)
    expect(hear(Number.NaN, [])).rejects.toThrow('not a stop sign')
  })
})

describe('what the presser is told', () => {
  it('never claims Discord was told unless it was', () => {
    const said = (up: boolean, posted: boolean, unconfirmed: boolean, trying = false) =>
      stopSaid({ at: up ? 1 : null, posted, unconfirmed, trying })
    expect(said(true, true, false)).toContain('Discord show the pause')
    expect(said(true, false, true)).toContain('hasn’t confirmed')
    // The campaign may have no Discord at all, and needs none.
    expect(said(true, false, false)).toContain('doesn’t have this site open')
    expect(said(true, false, false)).not.toContain('Discord')
    expect(said(true, false, false, true)).toContain('keeps trying')
    expect(said(false, true, false)).toContain('couldn’t show it')
    expect(said(false, false, true)).toContain('tell them yourself')
  })
})
