import { describe, expect, it } from 'bun:test'
import type { RelayBinding } from 'kithtown/bot/relay'
import { fakeKith } from 'kithtown/client/testing'
import type { StopPressed } from '../../table/protocol'
import { stopSaid } from '../../table/stop'
import type { Identity } from '../auth/index'
import { STOP_FAILED } from '../stop'
import { TableLogic } from '../table/room'
import { handleTables, type TableInfo, type TableRooms } from '../tables'
import { roomSql, testSql } from './db'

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
    bound: true,
    bot: 'up' as 'up' | 'refused' | 'silent',
    stopBody: null as object | null
  }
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
          return async (p: Parameters<TableLogic['stop']>[0]) => room.stop(p, now.at)
        if (name === 'stopTold')
          return async (told: Parameters<TableLogic['stopTold']>[0]) => room.stopTold(told, now.at)
        if (name === 'unseat') return async (a: string) => room.unseat(a)
        if (name === 'liftStop')
          return async (a: string, at: number) => room.liftStop(a, at, now.at)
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
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    posts.length = 0
  }
  const seen = (as: Identity) => room.snapshot(as.accountId, new Set())?.stop
  return { call, t, kith, room, now, posts, press, bind, link, seen, sql }
}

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
    const pressed = table.stop({ accountId: 'rae', name: 'Rae' }, 1)
    const told = { pause: pressed.at ?? 0, kith: { id: null } }
    table.stopTold(told, 2)
    expect(kept()).toContain('rae')
    table.unseat('rae')
    expect(kept()).not.toContain('rae')
    table.stopTold(told, 3)
    expect(kept()).not.toContain('rae')
    table.wipe()
    table.stopTold(told, 4)
    expect(kept()).not.toContain('rae')
  })

  it('keeps a newer pause’s word when an older one’s comes in late', () => {
    const table = new TableLogic(roomSql())
    table.open({
      id: 't',
      gm: { accountId: 'gm', name: 'Morgan' },
      name: 'V',
      fear: 0,
      countdowns: []
    })
    const gm = { accountId: 'gm', name: 'Morgan' }
    const first = table.stop(gm, 1).at ?? 0
    table.liftStop('gm', first, 2)
    const second = table.stop(gm, 3).at ?? 0
    table.stopTold({ pause: second, byKith: 'sent' }, 4)
    table.stopTold({ pause: first, byBot: 'no', byKith: 'unsure' }, 5)
    expect(table.stop(gm, 6)).toEqual({ at: second, post: 'sent' })
  })

  it('is left out of the nightly backup, name and all', async () => {
    const { room, press } = await world()
    await press(RAE)
    const { meta } = room.dump(0).tables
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

  it('knows an earlier press of Kith.town’s after somebody else’s', async () => {
    const { call, t, link, press, posts, now, kith, seen } = await world()
    await link()
    kith.state.seated.add(KIT.discordId)
    const pressed = async (as: Identity, id: string) => {
      now.stopBody = { id, posted: true, unconfirmed: false, postGaveUp: false }
      await press(as)
      await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    }
    await pressed(RAE, 'p1')
    await pressed(KIT, 'p2')
    expect(posts).toEqual([])
    await pressed(RAE, 'p1')
    expect(posts).toHaveLength(1)
  })

  it('tells Discord once of a pause a second person joins', async () => {
    const { call, t, link, bind, press, posts, now, kith, seen } = await world()
    await link()
    bind()
    kith.state.seated.add(KIT.discordId)
    now.stopBody = { id: 'p1', posted: true, unconfirmed: false, postGaveUp: false }
    await press(RAE)
    await call(GM, 'DELETE', `${t.id}/stop/?at=${seen(GM)?.at}`)
    now.stopBody = { id: 'p2', posted: true, unconfirmed: false, postGaveUp: false }
    await press(KIT)
    now.stopBody = { id: 'p1', posted: true, unconfirmed: false, postGaveUp: false }
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toEqual([])
  })

  it('goes through the bot for a second pause Kith.town takes for the first', async () => {
    const { call, t, link, press, posts } = await world()
    await link()
    await press(RAE)
    // Still up: the first post stands for this press too.
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toEqual([])
    await call(RAE, 'DELETE', `${t.id}/stop/?at=${10 * MINUTE}`)
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
  })

  it('leaves it to Kith.town while it keeps trying, unless it has no channel to try', async () => {
    const { link, press, posts, kith, now } = await world()
    await link()
    now.stopBody = { id: 'p1', posted: false, unconfirmed: false, postGaveUp: false }
    expect((await press(RAE)).body.stop).toMatchObject({ posted: false, trying: true })
    expect(posts).toEqual([])
    kith.state.channel = false
    now.stopBody = { ...now.stopBody, id: 'p2' }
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
    other.kith.state.seated.add(KIT.discordId)
    // Kith.town told its group's channel, but this table's own refused: neither yes nor no.
    other.now.at += 3 * MINUTE
    await other.call(GM, 'DELETE', `${other.t.id}/stop/?at=${other.seen(GM)?.at}`)
    other.now.bot = 'refused'
    expect((await other.press(KIT)).body.stop).toMatchObject({ posted: false, unconfirmed: true })
  })

  it('knows a press cut off on its way when Kith.town answers the next pause with it', async () => {
    const { call, t, link, press, posts, now, kith, seen } = await world()
    await link()
    kith.state.up = false
    now.bot = 'refused'
    await press(RAE)
    await call(RAE, 'DELETE', `${t.id}/stop/?at=${seen(RAE)?.at}`)
    kith.state.up = true
    now.bot = 'up'
    posts.length = 0
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
  })

  it('counts nothing Kith.town never got as an earlier press', async () => {
    const { call, t, link, press, posts, now, seen } = await world()
    await link()
    now.bound = false
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
    await call(RAE, 'DELETE', `${t.id}/stop/?at=${seen(RAE)?.at}`)
    now.bound = true
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(1)
  })

  it('goes on knowing it, however often the next pause is pressed', async () => {
    const { call, t, link, press, posts, now, kith, seen } = await world()
    await link()
    kith.state.up = false
    await press(RAE)
    await call(RAE, 'DELETE', `${t.id}/stop/?at=${seen(RAE)?.at}`)
    kith.state.up = true
    now.at += MINUTE / 3
    expect((await press(RAE)).body.stop).toMatchObject({ posted: false })
    expect((await press(RAE)).body.stop).toMatchObject({ posted: false })
    expect(posts).toHaveLength(1)
    now.at += MINUTE
    expect((await press(RAE)).body.stop).toMatchObject({ posted: true })
    expect(posts).toHaveLength(2)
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
