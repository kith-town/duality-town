import { describe, expect, it } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import type { Identity } from '../auth/index'
import { sweepLeaves, tellLeftBefore } from '../kithSeats'
import { unseat } from '../kithUnseat'
import { handleTables, type TableInfo, type TableRooms } from '../tables'
import { testSql } from './db'

/** Coming off a campaign here is said on Kith.town too (docs/adr/006-kith-managed-tables.md). */

const ORIGIN = 'https://duality.town'
const GM_ID = '111111111111111111'
const RAE_ID = '222222222222222222'
const who = (n: string, discordId: string): Identity => ({
  accountId: `acct-${n}`,
  discordId,
  name: n,
  avatarUrl: null,
  admin: false
})
const GM = who('gm', GM_ID)
const RAE = who('rae', RAE_ID)

const rooms: TableRooms = () =>
  new Proxy({}, { get: () => async () => undefined }) as ReturnType<TableRooms>

/** Rae seated here and on Kith, on a campaign that is on both. */
async function world() {
  const kith = fakeKith({ gm: GM_ID, players: [GM_ID] })
  const sql = testSql()
  for (const w of [GM, RAE])
    await sql.run(
      'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      w.accountId,
      w.discordId
    )
  await sql.run('insert into kith_linked (account_id, linked_at) values (?, 0)', GM.accountId)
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
      Date.now(),
      kith.binding
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const t = (await (
    await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
  ).json()) as TableInfo
  await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
  const join = () => call(RAE, 'POST', 'join/', { invite: t.invite })
  await join()
  expect(kith.state.seated.has(RAE_ID)).toBe(true)
  const waiting = () => sql.all('select account_id, removed from seat_leaves')
  return { kith, sql, call, t, join, waiting }
}

describe('coming off a campaign that is on Kith.town', () => {
  it('leaves it there too, as the player', async () => {
    const { kith, call, t, waiting } = await world()
    expect((await call(RAE, 'DELETE', `${t.id}/`)).status).toBe(204)
    expect(kith.state.left).toEqual([{ viewer: RAE_ID, body: { leftAt: expect.any(Number) } }])
    expect(await waiting()).toEqual([])
    // Again, with no seat: nothing more to say.
    await call(RAE, 'DELETE', `${t.id}/`)
    expect(kith.state.left).toHaveLength(1)
  })

  it('says it was the GM who removed them', async () => {
    const { kith, call, t } = await world()
    expect((await call(GM, 'DELETE', `${t.id}/seats/${RAE.accountId}/`)).status).toBe(204)
    expect(kith.state.left).toEqual([
      { viewer: RAE_ID, body: { removed: true, leftAt: expect.any(Number) } }
    ])
  })

  it('waits while Kith.town is away, and the hourly job says it', async () => {
    const { kith, sql, call, t, waiting } = await world()
    kith.state.up = false
    expect((await call(RAE, 'DELETE', `${t.id}/`)).status).toBe(204)
    expect(await waiting()).toEqual([{ account_id: RAE.accountId, removed: 0 }])
    expect(await sweepLeaves(sql, kith.binding)).toBe(1)
    expect(await waiting()).toHaveLength(1)
    kith.state.up = true
    await sweepLeaves(sql, kith.binding)
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    expect(await waiting()).toEqual([])
    expect(await sweepLeaves(sql, kith.binding)).toBe(0)
  })

  it('is forgotten when they join again first', async () => {
    const { kith, sql, call, t, join, waiting } = await world()
    kith.state.up = false
    await call(RAE, 'DELETE', `${t.id}/`)
    kith.state.up = true
    await join()
    expect(await waiting()).toEqual([])
    await sweepLeaves(sql, kith.binding)
    expect(kith.state.seated.has(RAE_ID)).toBe(true)
  })

  it('a removal Kith.town refuses for a campaign deleted here since is settled, not asked for ever', async () => {
    const { kith, sql, call, t, waiting } = await world()
    kith.state.up = false
    await call(GM, 'DELETE', `${t.id}/seats/${RAE.accountId}/`)
    expect(await waiting()).toHaveLength(1)
    await sql.run('delete from live_tables')
    expect(await waiting()).toHaveLength(1)
    kith.state.up = true
    // No to the removal, as nobody here can say whose campaign it was; then they are back there.
    const asked: unknown[] = []
    kith.binding.fetch = (async (request: Request) => {
      asked.push(await request.clone().json())
      const code = asked.length === 1 ? 'forbidden' : 'conflict'
      return Response.json(
        { error: { code, message: 'No.' } },
        { status: code === 'forbidden' ? 403 : 409 }
      )
    }) as typeof kith.binding.fetch
    await sweepLeaves(sql, kith.binding)
    const leftAt = expect.any(Number)
    expect(asked).toEqual([{ removed: true, leftAt }, { leftAt }])
    expect(await waiting()).toEqual([])
  })

  it('says nothing for a campaign Kith.town has nothing to do with', async () => {
    const { kith, sql, call, t, waiting } = await world()
    await sql.run('update live_tables set kith_campaign_id = null')
    await call(RAE, 'DELETE', `${t.id}/`)
    expect(kith.state.left).toEqual([])
    expect(await waiting()).toEqual([])
  })

  it('opening the page never puts back a player who left on Kith.town, and says why', async () => {
    const { kith, sql, call, t, join } = await world()
    kith.state.membersOnly = true
    kith.state.seated.delete(RAE_ID)
    kith.state.left.push({ viewer: RAE_ID, body: { leftAt: expect.any(Number) } })
    const read = async () =>
      (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as {
        table: unknown
        says?: string
      }
    // Its answer from their join is kept an hour, then it is asked again, once.
    await sql.run('update kith_seat_asks set answered_at = 0')
    const first = await read()
    expect(first.table).toBeNull()
    expect(first.says).toBeString()
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    const asks = kith.state.asks.filter(a => a.startsWith('PUT')).length
    expect(await read()).toEqual(first)
    expect(kith.state.asks.filter(a => a.startsWith('PUT'))).toHaveLength(asks)
    // The invite here does.
    await join()
    expect((await read()).table).toMatchObject({ name: 'The Hollow Crown' })
  })
  it('an invite followed while Kith.town was away has them back there once it answers', async () => {
    const { kith, sql, call, t, join } = await world()
    await call(RAE, 'DELETE', `${t.id}/`)
    kith.state.up = false
    await join()
    kith.state.up = true
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    const read = async () =>
      ((await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as { table: { member: boolean } })
        .table
    expect((await read()).member).toBe(true)
    expect(kith.state.seated.has(RAE_ID)).toBe(true)
    expect(await sql.all('select invited_at from table_seats')).toEqual([{ invited_at: null }])
  })

  it('a late word from Kith.town never takes back a seat they followed the invite to since', async () => {
    const { sql, join } = await world()
    await sql.run('update table_seats set joined_at = 1')
    await join()
    const late = {
      discordId: RAE_ID,
      kithCampaignId: 'c1',
      gm: GM_ID,
      leftAt: 5
    }
    await unseat(sql, rooms, late)
    expect(await sql.all('select 1 from table_seats')).toHaveLength(1)
    await unseat(sql, rooms, { ...late, leftAt: Math.ceil(Date.now() / 1000) })
    expect(await sql.all('select 1 from table_seats')).toHaveLength(0)
  })

  it('a seat Kith.town gave as they left here is given up there', async () => {
    const { kith, sql, call, t } = await world()
    // Off it there, and seated again by a page of theirs still open as they leave here.
    kith.state.seated.delete(RAE_ID)
    kith.state.membersOnly = true
    await sql.run('update table_seats set invited_at = joined_at')
    await sql.run('delete from kith_seat_asks')
    const bound = kith.binding.fetch
    kith.binding.fetch = (async (request: Request) => {
      const res = await bound(request)
      if (request.method === 'PUT') await sql.run('delete from table_seats')
      return res
    }) as typeof bound
    await call(RAE, 'GET', `${t.id}/kith/`)
    expect(kith.state.seats.length).toBeGreaterThan(1)
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    expect(await sql.all('select 1 from seat_leaves')).toEqual([])
  })
  it('a no to the invite is asked again as an invite, an hour later', async () => {
    const { kith, sql, call, t, join } = await world()
    kith.state.membersOnly = true
    kith.state.seated.delete(RAE_ID)
    const asked: unknown[] = []
    const bound = kith.binding.fetch
    let full = true
    kith.binding.fetch = (async (request: Request) => {
      if (request.method !== 'PUT') return bound(request)
      asked.push(await request.clone().json())
      return full
        ? new Response(JSON.stringify({ error: { code: 'conflict', message: 'Full.' } }), {
            status: 409
          })
        : bound(request)
    }) as typeof bound
    await join()
    const read = async () => (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object
    await read()
    expect(asked).toEqual([{ invited: true }])
    full = false
    await sql.run('update kith_seat_asks set answered_at = 0')
    expect(await read()).toMatchObject({ table: { member: true } })
    expect(asked).toEqual([{ invited: true }, { invited: true }])
    // Left there since: their page opening no longer counts as an invite.
    kith.state.seated.delete(RAE_ID)
    await sql.run('update kith_seat_asks set answered_at = 0')
    await read()
    expect(asked.at(-1)).toEqual({ invited: false })
  })
  it('a leaving waits past the campaign here being deleted', async () => {
    const { kith, sql, call, t, waiting } = await world()
    kith.state.up = false
    await call(GM, 'DELETE', `${t.id}/seats/${RAE.accountId}/`)
    await call(GM, 'DELETE', `${t.id}/`)
    expect(await waiting()).toHaveLength(1)
    kith.state.up = true
    await sweepLeaves(sql, kith.binding)
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    expect(await waiting()).toEqual([])
  })

  it('is said before the account is deleted', async () => {
    const { kith, sql, call, t, waiting } = await world()
    kith.state.up = false
    await call(RAE, 'DELETE', `${t.id}/`)
    kith.state.up = true
    await tellLeftBefore(kith.binding, sql, RAE.accountId)
    expect(kith.state.seated.has(RAE_ID)).toBe(false)
    expect(await waiting()).toEqual([])
  })
})
