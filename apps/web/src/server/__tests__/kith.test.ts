import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { KITH_REFUSALS } from '../kith'
import { handleTables, type TableInfo, type TableRooms } from '../tables'
import { testSql } from './db'

/** A live table run on Kith (docs/adr/006-kith-managed-tables.md): the link, the panel, the answer. */

const ORIGIN = 'https://duality.town'
const who = (n: string, discordId: string): Identity => ({
  accountId: `acct-${n}`,
  discordId,
  name: n,
  avatarUrl: null,
  admin: false,
})
const GM = who('gm', '1')
const RAE = who('rae', '2')
const KIT = who('kit', '3')

/** A Kith that knows table `c1`, run by the GM, with a seat for Rae and one session to come. */
function fakeKith() {
  const state = {
    up: true,
    odd: false,
    intent: null as string | null,
    viewers: [] as (string | null)[],
    stops: [] as (string | null)[],
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const binding = {
    fetch: async (request: Request): Promise<Response> => {
      if (!state.up) throw new TypeError('Network connection lost.')
      if (state.odd) return json({ error: { code: 'invalid', message: 'Odd.' } }, 400)
      const path = new URL(request.url).pathname.replace(/^\/v1/, '')
      const viewer = request.headers.get('kith-viewer')
      state.viewers.push(viewer)
      if (path === '/campaigns/c1')
        return json({
          id: 'c1',
          listing: { name: 'The Hollow Crown' },
          member: true,
          canEdit: viewer === '1',
        })
      if (path === '/campaigns/c1/sessions')
        return json({
          upcoming: [
            {
              sessionId: 's1',
              title: 'Session 4',
              startsAt: 1,
              tally: { in: 0 },
              canAnswer: true,
              myIntent: state.intent,
            },
          ],
          past: [],
        })
      if (path === '/sessions/s1/rsvp' && request.method === 'PUT') {
        state.intent = ((await request.json()) as { intent: string }).intent
        return json({ ok: true })
      }
      if (path === '/homes/c1/stop' && request.method === 'POST') {
        state.stops.push(viewer)
        return json({
          id: 'p1',
          posted: true,
          unconfirmed: false,
          emailed: true,
          postGaveUp: false,
          emailGaveUp: false,
        })
      }
      return json({ error: { code: 'not_found', message: 'No such table.' } }, 404)
    },
  }
  return { binding, state }
}

const rooms: TableRooms = () =>
  new Proxy({}, { get: () => async () => undefined }) as ReturnType<TableRooms>

function world(kith = fakeKith()) {
  const sql = testSql()
  for (const w of [GM, RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(w.accountId, w.discordId)
  const call = async (as: Identity, method: string, path: string, body?: unknown, bound = true) => {
    const res = await handleTables(
      new Request(`${ORIGIN}/api/tables/${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      sql,
      async () => as,
      rooms,
      1000,
      bound ? kith.binding : undefined,
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const table = async () => {
    const t = (await (
      await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    ).json()) as TableInfo
    await call(RAE, 'POST', 'join/', { invite: t.invite })
    return t
  }
  return { call, table, kith }
}

describe('a live table run on Kith', () => {
  it('the GM links a Kith table they run; the party sees it, asked as each of them', async () => {
    const { call, table, kith } = world()
    const t = await table()
    const linked = await call(GM, 'PUT', `${t.id}/kith/`, {
      link: 'https://kith.town/table/campaign/c1',
    })
    expect(linked.status).toBe(200)
    const seen = (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as {
      table: { name: string; url: string }
    }
    expect(seen.table).toMatchObject({
      name: 'The Hollow Crown',
      url: 'https://kith.town/table/campaign/c1',
    })
    expect(kith.state.viewers.at(-1)).toBe('2')
    const tables = (await (await call(RAE, 'GET', '')).json()) as { tables: TableInfo[] }
    expect(tables.tables[0]?.kithCampaignId).toBe('c1')
  })

  it('refuses a link that is not Kith, a table the GM does not run, a player, and a stranger', async () => {
    const { call, table } = world()
    const t = await table()
    const refusal = async (r: Response) =>
      ((await r.json()) as { errorMessage: string }).errorMessage
    expect(
      await refusal(await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://example.com' })),
    ).toBe(KITH_REFUSALS.notALink)
    expect(await refusal(await call(GM, 'PUT', `${t.id}/kith/`, { link: 'nope1' }))).toBe(
      KITH_REFUSALS.notFound,
    )
    expect((await call(RAE, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(403)
    expect((await call(KIT, 'GET', `${t.id}/kith/`)).status).toBe(404)
  })

  it('a player answers the next session on Kith; a blank link unlinks', async () => {
    const { call, table } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    const answered = (await (
      await call(RAE, 'PUT', `${t.id}/kith/answer/`, { sessionId: 's1', intent: 'in' })
    ).json()) as { table: { next: { myIntent: string } } }
    expect(answered.table.next.myIntent).toBe('in')
    expect(
      (await call(RAE, 'PUT', `${t.id}/kith/answer/`, { sessionId: 's9', intent: 'in' })).status,
    ).toBe(409)
    expect(
      (await call(RAE, 'PUT', `${t.id}/kith/answer/`, { sessionId: 's1', intent: 'late' })).status,
    ).toBe(400)
    await call(GM, 'PUT', `${t.id}/kith/`, { link: ' ' })
    expect((await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
    })
  })

  it('with Kith unreachable or unbound, the table shows none and plays on', async () => {
    const { call, table, kith } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    kith.state.up = false
    expect((await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
    })
    kith.state.up = true
    kith.state.odd = true
    const odd = await call(RAE, 'GET', `${t.id}/kith/`)
    expect(odd.status).toBe(200)
    expect((await odd.json()) as object).toEqual({ table: null })
    kith.state.odd = false
    expect(
      (await (await call(RAE, 'GET', `${t.id}/kith/`, undefined, false)).json()) as object,
    ).toEqual({ table: null })
  })

  it('a player presses the stop sign, and Kith runs it as them', async () => {
    const { call, table, kith } = world()
    const t = await table()
    expect((await call(RAE, 'POST', `${t.id}/kith/stop/`)).status).toBe(404)
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    const pressed = await call(RAE, 'POST', `${t.id}/kith/stop/`)
    expect(pressed.status).toBe(200)
    expect(((await pressed.json()) as { stop: { posted: boolean } }).stop.posted).toBe(true)
    expect(kith.state.stops).toEqual(['2'])
    expect((await call(KIT, 'POST', `${t.id}/kith/stop/`)).status).toBe(404)
  })

  it('says to tell the table yourself when Kith cannot take the stop sign', async () => {
    const { call, table, kith } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    kith.state.up = false
    const down = await call(RAE, 'POST', `${t.id}/kith/stop/`)
    expect(down.status).toBe(503)
    expect(((await down.json()) as { errorMessage: string }).errorMessage).toBe(
      KITH_REFUSALS.stopUnreachable,
    )
    kith.state.up = true
    const unbound = await call(RAE, 'POST', `${t.id}/kith/stop/`, undefined, false)
    expect(unbound.status).toBe(503)
  })
})
