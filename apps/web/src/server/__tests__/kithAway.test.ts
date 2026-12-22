import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import type { KithBinding } from 'kithtown/client'
import { d1Sql } from 'kithtown/worker/d1'
import { testDatabase } from 'kithtown/worker/d1/testing'
import { appMeta, seatRedirect } from '../appPage'
import type { Identity } from '../auth/index'
import { botStore } from '../botStore'
import { handleCampaigns } from '../campaigns'
import { shown, tellKithGone } from '../kithAway'
import { handleTables, type TableRoomStub, type TableRooms, tableSocket } from '../tables'

/** Campaigns that come and go with Kith.town (`src/server/kithAway.ts`). */

const ORIGIN = 'https://duality.town'
const person = (accountId: string, discordId: string): Identity => ({
  accountId,
  discordId,
  name: accountId,
  avatarUrl: null,
  admin: false
})
const GM = person('acct-gm', '111111111111111111')
const RAE = person('acct-rae', '222222222222222222')
const INVITE = 'an-invite-long-enough'

function world(answers: number[] = []) {
  const db = testDatabase({ migrations: join(import.meta.dir, '../../../migrations') })
  const sql = { ...d1Sql(db), sqlite: db.sqlite }
  const run = (q: string, ...b: (string | number | null)[]) => sql.sqlite.query(q).run(...b)
  for (const who of [GM, RAE])
    run(
      'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      who.accountId,
      who.discordId
    )
  for (const [id, kith] of [
    ['tablehidden', 'k1'],
    ['tableplain', null],
    ['tableother', 'k2']
  ] as const) {
    run(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
       values (?, ?, ?, ?, ?, 'Morgan', 0, ?)`,
      id,
      GM.accountId,
      `camp-${id}`,
      `${INVITE}-${id}`,
      id,
      kith
    )
    run(
      'insert into table_seats (table_id, account_id, joined_at) values (?, ?, 0)',
      id,
      RAE.accountId
    )
    run(
      'insert into campaigns (account_id, id, body, updated_at) values (?, ?, ?, 0)',
      GM.accountId,
      `camp-${id}`,
      '{}'
    )
    run(
      `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
       values (?, 'g', ?, ?, 0)`,
      `chan-${id}`,
      GM.accountId,
      `camp-${id}`
    )
  }
  const away: string[] = []
  const rooms: TableRooms = id =>
    new Proxy({} as TableRoomStub, {
      get: (_, method) => async () => {
        if (method === 'sendAway') away.push(id)
        return method === 'fetch' ? new Response(null) : undefined
      }
    })
  const told: unknown[] = []
  const kith: KithBinding = {
    fetch: async request => {
      const at = new URL(request.url).pathname
      if (!at.endsWith('/site-campaign-gone')) return new Response(null, { status: 404 })
      told.push(await request.json())
      const status = answers.shift() ?? 200
      return Response.json({ outcome: 'removed' }, { status })
    }
  }
  const tables = async (who: Identity, method: string, path = '', body?: unknown) =>
    (await handleTables(
      new Request(`${ORIGIN}/api/tables/${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      sql,
      async () => who,
      rooms,
      1,
      kith
    )) as Response
  const list = async (who: Identity) => {
    const answer = (await (await tables(who, 'GET')).json()) as {
      tables: { id: string }[]
      away: string[]
      awaySeats: string[]
    }
    return { tables: answer.tables.map(t => t.id), away: answer.away, awaySeats: answer.awaySeats }
  }
  const socket = async (who: Identity, id: string, through: TableRooms = rooms) =>
    (
      await tableSocket(
        new Request(`${ORIGIN}/api/tables/${id}/socket/`, {
          headers: { upgrade: 'websocket', origin: ORIGIN }
        }),
        id,
        sql,
        async () => who,
        through
      )
    ).status
  const forget = async (id: string) =>
    (await handleCampaigns(
      new Request(`${ORIGIN}/api/campaigns/${id}/`, {
        method: 'DELETE',
        headers: { origin: ORIGIN }
      }),
      sql,
      async () => GM,
      rooms,
      1,
      kith
    )) as Response
  return { db, sql, rooms, away, told, kith, tables, list, socket, forget }
}

describe('a campaign hidden on Kith.town', () => {
  it('is hidden here from its GM and players until it shows again, with nothing lost', async () => {
    const { sql, rooms, away, tables, list, socket } = world()
    expect(await shown(sql, rooms, { kithCampaignId: 'k1', shown: false })).toEqual({ ok: true })
    await shown(sql, rooms, { kithCampaignId: 'k1', shown: false })
    expect(away).toEqual(['tablehidden', 'tablehidden'])

    expect(await list(GM)).toEqual({
      tables: ['tableother', 'tableplain'],
      away: ['camp-tablehidden'],
      awaySeats: []
    })
    expect(await list(RAE)).toEqual({
      tables: ['tableother', 'tableplain'],
      away: [],
      awaySeats: ['tablehidden']
    })
    for (const who of [GM, RAE]) {
      expect(await socket(who, 'tablehidden')).toBe(403)
      expect(await socket(who, 'tableplain')).toBe(200)
      expect((await tables(who, 'GET', 'tablehidden/kith/')).status).toBe(404)
      expect(await (await tables(who, 'GET', 'at/chan-tablehidden/')).json()).toEqual({})
      expect(await (await tables(who, 'GET', 'at/chan-tableplain/')).json()).not.toEqual({})
    }
    expect((await tables(RAE, 'POST', 'join/', { invite: `${INVITE}-tablehidden` })).status).toBe(
      404
    )
    expect(
      (await tables(GM, 'POST', '', { campaignId: 'camp-tablehidden', name: 'x', fear: 0 })).status
    ).toBe(409)
    expect((await tables(RAE, 'GET', `join/${INVITE}-tablehidden/`)).status).toBe(404)
    expect((await tables(RAE, 'GET', `join/${INVITE}-tableplain/`)).status).toBe(200)
    const seatOf = (kind: string, id: string) =>
      seatRedirect(sql, new Request(ORIGIN), [kind, id, 'pc', RAE.accountId], {
        who: async () => null,
        rooms: () => ({ characterOf: async () => 'abcd' }) as unknown as TableRoomStub
      })
    expect(await seatOf('t', 'tablehidden')).toBeNull()
    expect(await seatOf('g', 'camp-tablehidden')).toBeNull()
    expect(await seatOf('t', 'tableplain')).toBe('/build/c/abcd/')
    expect(await appMeta(sql, '/campaigns/t/tablehidden/')).toBeNull()
    expect(await appMeta(sql, '/campaigns/t/tableplain/')).not.toBeNull()

    await shown(sql, rooms, { kithCampaignId: 'k1', shown: true })
    expect((await list(RAE)).tables).toEqual(['tablehidden', 'tableother', 'tableplain'])
    expect(await list(GM)).toMatchObject({ away: [] })
    expect(await socket(RAE, 'tablehidden')).toBe(200)
  })

  it('turns away somebody connecting as it is hidden', async () => {
    const { sql, rooms, away, socket } = world()
    const hidesMeanwhile: TableRooms = id =>
      new Proxy(rooms(id), {
        get: (stub, method) => async () => {
          if (method === 'fetch')
            await sql.run("insert into kith_away (kith_campaign_id, away_at) values ('k1', 1)")
          return (stub as unknown as Record<string, () => Promise<unknown>>)[method as string]?.()
        }
      })
    await socket(RAE, 'tablehidden', hidesMeanwhile)
    expect(away).toEqual(['tablehidden'])
  })

  it('may still be deleted by its GM, its table with it, though a player can’t leave', async () => {
    const { sql, rooms, tables } = world()
    await shown(sql, rooms, { kithCampaignId: 'k1', shown: false })
    expect((await tables(RAE, 'DELETE', 'tablehidden/')).status).toBe(404)
    expect((await tables(GM, 'DELETE', 'tablehidden/')).status).toBe(204)
    expect(await sql.first("select 1 from live_tables where id = 'tablehidden'")).toBeNull()
  })

  it('is left alone by the Discord bot', async () => {
    const { db, sql, rooms } = world()
    const bot = botStore(db)
    await shown(sql, rooms, { kithCampaignId: 'k1', shown: false })
    expect(await bot.binding('chan-tablehidden')).toBeNull()
    expect(await bot.binding('chan-tableplain')).not.toBeNull()
    expect((await bot.campaigns(GM.accountId)).map(c => c.id).sort()).toEqual([
      'camp-tableother',
      'camp-tableplain'
    ])
  })

  it('takes only a Kith campaign and a yes or no', async () => {
    const { sql, rooms } = world()
    await expect(shown(sql, rooms, { kithCampaignId: 'k1' })).rejects.toThrow()
    await expect(shown(sql, rooms, { kithCampaignId: 'a b', shown: false })).rejects.toThrow()
  })
})

describe('a campaign deleted here', () => {
  it('is told to Kith.town once its GM deletes it, and only if it was on it', async () => {
    const { told, tables, forget } = world()
    await forget('camp-tablehidden')
    expect(told).toEqual([{ campaignId: 'k1' }])
    await forget('camp-tableplain')
    expect(told).toHaveLength(1)
    // A player leaving deletes nothing.
    await tables(RAE, 'DELETE', 'tableother/')
    expect(told).toHaveLength(1)
    await tables(GM, 'DELETE', 'tableother/')
    expect(told).toEqual([{ campaignId: 'k1' }, { campaignId: 'k2' }])
  })

  it('is told even when the campaign itself could not be marked gone, or was only asked onto it', async () => {
    const { sql, told, forget } = world()
    const run = sql.run
    sql.run = async (q, ...b) => {
      if (q.includes('insert into campaigns')) throw new Error('D1 hiccup')
      return run(q, ...b)
    }
    await expect(forget('camp-tablehidden')).rejects.toThrow('D1 hiccup')
    sql.run = run
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(told).toEqual([{ campaignId: 'k1' }])
    sql.sqlite
      .query(
        "update live_tables set kith_campaign_id = null, kith_asked_id = 'k2' where id = 'tableother'"
      )
      .run()
    await forget('camp-tableother')
    expect(told).toEqual([{ campaignId: 'k1' }, { campaignId: 'k2' }])
  })

  it('is not told while another table here is linked to it', async () => {
    const { sql, told, forget } = world()
    sql.sqlite.query("update live_tables set kith_campaign_id = 'k1' where id = 'tableother'").run()
    await forget('camp-tablehidden')
    expect(told).toEqual([])
  })

  it('is told once more when Kith.town misses it, and never fails the deletion', async () => {
    const { sql, kith, told } = world([500, 500])
    sql.sqlite.query('delete from live_tables').run()
    await tellKithGone(kith, sql, GM, 'k1', 0)
    expect(told).toHaveLength(2)
  })
})
