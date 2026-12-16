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
    channel: true,
    characters: [] as { viewer: string | null; body: unknown }[],
    asked: [] as { viewer: string | null; body: unknown }[],
    /** Set: a members-only table, hidden from all but these and its GM until seated. */
    seatedOnKith: undefined as Set<string> | undefined,
    seats: [] as (string | null)[],
    /** Every request asked, answered or not. */
    asks: [] as string[],
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const binding = {
    fetch: async (request: Request): Promise<Response> => {
      state.asks.push(`${request.method} ${new URL(request.url).pathname}`)
      if (!state.up) throw new TypeError('Network connection lost.')
      if (state.odd) return json({ error: { code: 'invalid', message: 'Odd.' } }, 400)
      const path = new URL(request.url).pathname.replace(/^\/v1/, '')
      const viewer = request.headers.get('kith-viewer')
      state.viewers.push(viewer)
      if (path === '/campaigns/c1/seat' && request.method === 'PUT') {
        state.seats.push(viewer)
        if (viewer !== null) state.seatedOnKith?.add(viewer)
        return json({ campaignId: 'c1', outcome: 'joined' })
      }
      if (
        state.seatedOnKith !== undefined &&
        path.startsWith('/campaigns/c1') &&
        viewer !== '1' &&
        (viewer === null || !state.seatedOnKith.has(viewer))
      )
        return json({ error: { code: 'not_found', message: 'No such table.' } }, 404)
      if (path === '/campaigns/c1')
        return json({
          id: 'c1',
          listing: {
            name: 'The Hollow Crown',
            channelUrl: state.channel
              ? 'https://discord.com/channels/100000000000000001/200000000000000002'
              : null,
          },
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
          past: [
            {
              sessionId: 's0',
              number: 3,
              startsAt: 0,
              title: 'The bridge',
              recaps: [
                {
                  author: { id: '2', name: 'Rae', avatarUrl: null },
                  body: 'It held.',
                  writtenAt: 0,
                },
              ],
            },
          ],
        })
      if (path === '/sessions/s1/rsvp' && request.method === 'PUT') {
        state.intent = ((await request.json()) as { intent: string }).intent
        return json({ ok: true })
      }
      if (path === '/campaigns/c1/roster') {
        // Rae (2) plays at it, the GM (1) runs it; a seat shows the last character put on it.
        const seat = (id: string, role: 'gm' | 'player') => {
          const put = state.characters.filter((c) => c.viewer === id).at(-1)?.body as
            | { name: string; sheetUrl: string | null; description: string | null }
            | undefined
          return {
            person: { id, name: id, avatarUrl: null },
            character: put?.name ?? null,
            sheetUrl: put?.sheetUrl ?? null,
            description: put?.description ?? 'Scarred.',
            mine: viewer === id,
            role,
            state: 'in',
          }
        }
        return json({ roster: [seat('1', 'gm'), seat('2', 'player')] })
      }
      if (path === '/homes/c1/character' && request.method === 'PUT') {
        state.characters.push({ viewer, body: await request.json() })
        return json({ ok: true })
      }
      if (path === '/site-campaigns' && request.method === 'POST') {
        state.asked.push({ viewer, body: await request.json() })
        return json({ campaignId: 'c1' }, 201)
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

/** A table its GM took off Kith.town before that was retired: its row kept, its link gone. */
function takenOffBefore(sql: ReturnType<typeof testSql>, id: string) {
  sql.sqlite
    .query(
      `insert into kith_off (account_id, campaign_id, kith_campaign_id, off_at)
       select owner_id, campaign_id, nullif(coalesce(kith_campaign_id, kith_asked_id), ''), 1
       from live_tables where id = ?`,
    )
    .run(id)
  sql.sqlite.query('update live_tables set kith_campaign_id = null where id = ?').run(id)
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
  return { call, table, kith, sql }
}

describe('a Kith table’s Discord channel and recaps', () => {
  const bound = (sql: ReturnType<typeof testSql>) =>
    sql.sqlite
      .query('select channel_id, guild_id, account_id, campaign_id from discord_channels')
      .all()

  it('binds the Kith channel to the campaign when the GM links, and only then', async () => {
    const { call, table, sql } = world()
    const t = await table()
    await call(RAE, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toEqual([])
    const linked = (await (
      await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    ).json()) as { table: { recent: { recaps: { body: string }[] }[] } }
    expect(bound(sql)).toEqual([
      {
        channel_id: '200000000000000002',
        guild_id: '100000000000000001',
        account_id: GM.accountId,
        campaign_id: 'camp1',
      },
    ])
    expect(linked.table.recent[0]?.recaps[0]?.body).toBe('It held.')
  })

  it('a seated player reading the table never binds; a Kith table with no channel binds nothing', async () => {
    const kith = fakeKith()
    kith.state.channel = false
    const { call, table, sql } = world(kith)
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    await call(GM, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toEqual([])
    kith.state.channel = true
    await call(RAE, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toEqual([])
    await call(GM, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toHaveLength(1)
  })
})

describe('a seated player’s character on their Kith seat', () => {
  const save = (
    sql: ReturnType<typeof testSql>,
    account: Identity,
    id: string,
    body: Record<string, unknown>,
  ) =>
    sql.sqlite
      .query('insert into characters (account_id, id, body, updated_at) values (?, ?, ?, 0)')
      .run(account.accountId, id, JSON.stringify({ id, ...body }))

  it('puts its name and sheet address on Kith, as the player', async () => {
    const { call, table, kith, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    save(sql, RAE, 'ch1', { name: ' Marlowe ' })
    const res = await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch1' })
    expect((await res.json()) as unknown).toEqual({ synced: true })
    expect(kith.state.characters).toEqual([
      {
        viewer: '2',
        // The description written on Kith stays.
        body: {
          name: 'Marlowe',
          sheetUrl: 'https://duality.town/build/c/ch1/',
          description: 'Scarred.',
        },
      },
    ])
  })

  it('leaves a private sheet’s address out, and sends nobody else’s character', async () => {
    const { call, table, kith, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    save(sql, RAE, 'ch1', { name: 'Marlowe', private: true })
    save(sql, GM, 'ch2', { name: 'Not hers' })
    await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch1' })
    expect(kith.state.characters.map((c) => c.body)).toEqual([
      { name: 'Marlowe', sheetUrl: null, description: 'Scarred.' },
    ])
    expect((await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch2' })).status).toBe(
      404,
    )
    expect((await call(GM, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch2' })).status).toBe(
      403,
    )
    expect(kith.state.characters).toHaveLength(1)
  })

  it('answers synced: false when Kith is away, and the table plays on', async () => {
    const kith = fakeKith()
    const { call, table, sql } = world(kith)
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    save(sql, RAE, 'ch1', { name: 'Marlowe' })
    kith.state.up = false
    const res = await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch1' })
    expect(res.status).toBe(200)
    expect((await res.json()) as unknown).toEqual({ synced: false })
  })
})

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

  it('seats a player Kith.town has not seated yet as they open the table, so they see it too', async () => {
    const { call, kith, sql } = world()
    // Joined before a seat here was a seat on Kith.town: the table is hidden from them there.
    const RILEY = who('riley', '444444444444444444')
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(RILEY.accountId, RILEY.discordId)
    kith.state.seatedOnKith = new Set()
    const t = (await (
      await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    ).json()) as TableInfo
    await call(RILEY, 'POST', 'join/', { invite: t.invite })
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
    expect(kith.state.seats).toEqual([])
    const read = async (as: Identity) =>
      (
        (await (await call(as, 'GET', `${t.id}/kith/`)).json()) as {
          table: { runs: boolean } | null
        }
      ).table
    expect(await read(GM)).toMatchObject({ runs: true })
    expect(await read(RILEY)).toMatchObject({ name: 'The Hollow Crown', runs: false })
    expect(kith.state.seats).toEqual([RILEY.discordId])
    // Seated once: the next read asks nothing more.
    await read(RILEY)
    expect(kith.state.seats).toEqual([RILEY.discordId])
    // They leave the table on Kith.town (their record there stays): opening the table here
    // never seats them there again; only leaving it here and joining again would.
    kith.state.seatedOnKith?.delete(RILEY.discordId)
    expect(await read(RILEY)).toBeNull()
    expect(kith.state.seats).toEqual([RILEY.discordId])
  })

  it('Kith.town away seats nobody: a player’s read waits on one call, not two', async () => {
    const { call, kith, sql } = world()
    const RILEY = who('riley', '444444444444444444')
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(RILEY.accountId, RILEY.discordId)
    const t = (await (
      await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    ).json()) as TableInfo
    await call(RILEY, 'POST', 'join/', { invite: t.invite })
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
    kith.state.seatedOnKith = new Set()
    kith.state.up = false
    kith.state.asks.length = 0
    expect((await (await call(RILEY, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
    })
    expect(kith.state.asks.filter((a) => a.startsWith('PUT'))).toEqual([])
    // Back: the seat Kith never answered is asked again.
    kith.state.up = true
    expect(
      ((await (await call(RILEY, 'GET', `${t.id}/kith/`)).json()) as { table: unknown }).table,
    ).toMatchObject({ name: 'The Hollow Crown' })
  })

  it('the GM hides the Kith.town section for everyone and shows it again; a player may not', async () => {
    const { call, kith, table } = world()
    const t = await table()
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
    expect((await call(RAE, 'PUT', `${t.id}/kith/hide/`, { hidden: true })).status).toBe(403)
    expect((await call(GM, 'PUT', `${t.id}/kith/hide/`, { hidden: 'yes' })).status).toBe(400)
    expect(
      (await (await call(GM, 'PUT', `${t.id}/kith/hide/`, { hidden: true })).json()) as object,
    ).toEqual({
      table: null,
      hidden: true,
    })
    // Hidden: no player's read asks Kith.town; the table stays linked.
    const asked = kith.state.viewers.length
    for (const as of [RAE])
      expect((await (await call(as, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
        table: null,
        hidden: true,
      })
    expect(kith.state.viewers.length).toBe(asked)
    expect((await (await call(GM, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
      hidden: true,
    })
    const shown = (await (
      await call(GM, 'PUT', `${t.id}/kith/hide/`, { hidden: false })
    ).json()) as { table: { name: string } | null }
    expect(shown.table?.name).toBe('The Hollow Crown')
    const seen = (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as {
      table: { name: string } | null
    }
    expect(seen.table?.name).toBe('The Hollow Crown')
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

describe('a table made here runs on Kith.town on its own', () => {
  it('asks Kith.town for its side, as its GM, while the table is not on Kith.town', async () => {
    const { call, kith, sql } = world()
    const boss = who('boss', '123456789012345678')
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(boss.accountId, boss.discordId)
    const open = () =>
      call(boss, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    await open()
    expect(kith.state.asked).toEqual([
      { viewer: boss.discordId, body: { siteCampaignId: 'camp1', name: 'Marlowe' } },
    ])
    // Kith answered: opening it again asks nothing more while Kith links it.
    await open()
    expect(kith.state.asked).toHaveLength(1)
    // Linked, or taken off for good (kept by campaign, so a table made again stays off): nothing more.
    const t = sql.sqlite.query('select id, kith_asked_id from live_tables').get() as {
      id: string
      kith_asked_id: string
    }
    expect(t.kith_asked_id).toBe('c1')
    sql.sqlite.query("update live_tables set kith_campaign_id = 'c1'").run()
    await open()
    expect(kith.state.asked).toHaveLength(1)
    sql.sqlite.query('update live_tables set kith_campaign_id = null').run()
    // Taken off before Kith linked it: the Kith table it asked for is named, so provisioning it is refused.
    takenOffBefore(sql, t.id)
    expect(sql.sqlite.query('select kith_campaign_id from kith_off').get()).toEqual({
      kith_campaign_id: 'c1',
    })
    await call(boss, 'DELETE', `${t.id}/`)
    await open()
    expect(kith.state.asked).toHaveLength(1)
  })

  it('its GM can no longer take it off Kith.town, only hide its section', async () => {
    const { call, table } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    const off = await call(GM, 'PUT', `${t.id}/kith/`, { link: null, off: true })
    expect(off.status).toBe(409)
    expect(((await off.json()) as { errorMessage: string }).errorMessage).toBe(
      KITH_REFUSALS.cantTakeOff,
    )
    const seen = (await (await call(GM, 'GET', `${t.id}/kith/`)).json()) as {
      table: { name: string } | null
    }
    expect(seen.table?.name).toBe('The Hollow Crown')
  })

  it('a table its GM took off Kith.town before stays off: nothing links it again', async () => {
    const { call, table, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    takenOffBefore(sql, t.id)
    expect((await (await call(GM, 'GET', `${t.id}/kith/`)).json()) as unknown).toEqual({
      table: null,
      off: true,
    })
    const again = await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    expect(again.status).toBe(409)
    expect(((await again.json()) as { errorMessage: string }).errorMessage).toBe(KITH_REFUSALS.off)
  })

  it('a blank link alone, from a page open from before, only unlinks', async () => {
    const { call, table } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    expect(
      (await (await call(GM, 'PUT', `${t.id}/kith/`, { link: null })).json()) as unknown,
    ).toEqual({
      table: null,
    })
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
  })

  it('only its GM takes it off', async () => {
    const { call, table } = world()
    const t = await table()
    expect((await call(RAE, 'PUT', `${t.id}/kith/`, { link: null, off: true })).status).toBe(403)
  })
})
