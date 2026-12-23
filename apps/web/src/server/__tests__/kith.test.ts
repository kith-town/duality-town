import { describe, expect, it } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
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
  admin: false
})
const GM = who('gm', '1')
const RAE = who('rae', '2')
const KIT = who('kit', '3')

/** A table its GM took off Kith.town before that was retired: its row kept, its link gone. */
function takenOffBefore(sql: ReturnType<typeof testSql>, id: string) {
  sql.sqlite
    .query(
      `insert into kith_off (account_id, campaign_id, kith_campaign_id, off_at)
       select owner_id, campaign_id, nullif(coalesce(kith_campaign_id, kith_asked_id), ''), 1
       from live_tables where id = ?`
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
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(w.accountId, w.discordId)
  const call = async (as: Identity, method: string, path: string, body?: unknown, bound = true) => {
    const res = await handleTables(
      new Request(`${ORIGIN}/api/tables/${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      sql,
      async () => as,
      rooms,
      1000,
      bound ? kith.binding : undefined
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
        campaign_id: 'camp1'
      }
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
    // A page left open binds one picked since.
    await call(GM, 'GET', `${t.id}/kith/?again`)
    expect(bound(sql)).toHaveLength(1)
    // But one another campaign has by now stays there until this one is opened.
    const at = () => (bound(sql)[0] as { campaign_id: string }).campaign_id
    sql.sqlite.query("update discord_channels set campaign_id = 'camp2', kith_table = 't2'").run()
    await call(GM, 'GET', `${t.id}/kith/?again`)
    expect(at()).toBe('camp2')
    // Nor does one its GM let go there come here by itself.
    sql.sqlite.query('delete from discord_channels').run()
    sql.sqlite
      .query("insert into channels_let_go values (?, 'camp2', '200000000000000002')")
      .run(GM.accountId)
    await call(GM, 'GET', `${t.id}/kith/?again`)
    expect(bound(sql)).toEqual([])
    await call(GM, 'GET', `${t.id}/kith/`)
    expect(at()).toBe('camp1')
  })

  const link = { link: 'https://kith.town/table/campaign/c1' }
  const bind = (
    sql: ReturnType<typeof testSql>,
    channel: string,
    account: string,
    camp: string,
    kithTable: string | null = null
  ) =>
    sql.sqlite
      .query(`insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
         values (?, '100000000000000001', ?, ?, 0, ?)`)
      .run(channel, account, camp, kithTable)

  it('stays let go once unbound', async () => {
    const { call, table, kith, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    // As `/duality unbind` leaves it (`botStore.ts`).
    sql.sqlite
      .query("insert into channels_let_go values (?, 'camp1', '200000000000000002')")
      .run(GM.accountId)
    sql.sqlite.query('delete from discord_channels').run()
    for (const has of [true, false, true]) {
      kith.state.channel = has
      await call(GM, 'GET', `${t.id}/kith/`)
      expect(bound(sql)).toEqual([])
    }
  })

  it('takes the place of the one Kith named before, and of none bound by hand', async () => {
    const { call, table, sql } = world()
    const t = await table()
    bind(sql, '300000000000000003', GM.accountId, 'camp1', t.id)
    bind(sql, '400000000000000004', GM.accountId, 'camp1')
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    expect(
      bound(sql)
        .map(b => (b as { channel_id: string }).channel_id)
        .sort()
    ).toEqual(['200000000000000002', '400000000000000004'])
  })

  it('moves from another campaign Kith named it for', async () => {
    const { call, table, sql } = world()
    const t = await table()
    bind(sql, '200000000000000002', KIT.accountId, 'old', 'oldtable1')
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    expect(bound(sql)).toMatchObject([{ account_id: GM.accountId, campaign_id: 'camp1' }])
  })

  it('keeps its date when bound here already, so posts stay where they went', async () => {
    const { call, table, sql } = world()
    const t = await table()
    bind(sql, '200000000000000002', GM.accountId, 'camp1')
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    expect(sql.sqlite.query('select created_at from discord_channels').all()).toEqual([
      { created_at: 0 }
    ])
  })

  it('is let go when Kith has none for it any more', async () => {
    const { call, table, kith, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    expect(bound(sql)).toHaveLength(1)
    kith.state.channel = false
    await call(GM, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toEqual([])
  })

  it('is never taken from another campaign, but from one deleted', async () => {
    const { call, table, sql } = world()
    const t = await table()
    bind(sql, '200000000000000002', KIT.accountId, 'other')
    await call(GM, 'PUT', `${t.id}/kith/`, link)
    expect(bound(sql)).toMatchObject([{ account_id: KIT.accountId, campaign_id: 'other' }])
    sql.sqlite
      .query(
        'insert into campaigns (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, 1, 1)'
      )
      .run(KIT.accountId, 'other', '')
    await call(GM, 'GET', `${t.id}/kith/`)
    expect(bound(sql)).toMatchObject([{ account_id: GM.accountId, campaign_id: 'camp1' }])
  })
})

describe('a seated player’s character on their Kith seat', () => {
  const save = (
    sql: ReturnType<typeof testSql>,
    account: Identity,
    id: string,
    body: Record<string, unknown>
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
        body: {
          name: 'Marlowe',
          sheetUrl: 'https://duality.town/build/c/ch1/'
        }
      }
    ])
  })

  it('leaves a private sheet’s address out, and sends nobody else’s character', async () => {
    const { call, table, kith, sql } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://kith.town/table/campaign/c1' })
    save(sql, RAE, 'ch1', { name: 'Marlowe', private: true })
    save(sql, GM, 'ch2', { name: 'Not hers' })
    await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch1' })
    expect(kith.state.characters.map(c => c.body)).toEqual([{ name: 'Marlowe', sheetUrl: null }])
    expect((await call(RAE, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch2' })).status).toBe(
      404
    )
    expect((await call(GM, 'PUT', `${t.id}/kith/character/`, { characterId: 'ch2' })).status).toBe(
      403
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
      link: 'https://kith.town/table/campaign/c1'
    })
    expect(linked.status).toBe(200)
    const seen = (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as {
      table: { name: string; url: string }
    }
    expect(seen.table).toMatchObject({
      name: 'The Hollow Crown',
      url: 'https://kith.town/table/campaign/c1'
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
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(RILEY.accountId, RILEY.discordId)
    kith.state.membersOnly = true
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
    kith.state.seated.delete(RILEY.discordId)
    expect(await read(RILEY)).toBeNull()
    expect(kith.state.seats).toEqual([RILEY.discordId])
  })

  it('Kith.town away seats nobody: a player’s read waits on one call, not two', async () => {
    const { call, kith, sql } = world()
    const RILEY = who('riley', '444444444444444444')
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(RILEY.accountId, RILEY.discordId)
    const t = (await (
      await call(GM, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    ).json()) as TableInfo
    await call(RILEY, 'POST', 'join/', { invite: t.invite })
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
    kith.state.membersOnly = true
    kith.state.up = false
    kith.state.asks.length = 0
    expect((await (await call(RILEY, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
      why: 'away'
    })
    expect(kith.state.asks.filter(a => a.startsWith('PUT'))).toEqual([])
    // Back: the seat Kith never answered is asked again.
    kith.state.up = true
    expect(
      ((await (await call(RILEY, 'GET', `${t.id}/kith/`)).json()) as { table: unknown }).table
    ).toMatchObject({ name: 'The Hollow Crown' })
  })

  it('says why there is no Kith.town side: being set up, or no seat there', async () => {
    const { call, table, sql } = world()
    const t = await table()
    const read = async () => (await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object
    expect(await read()).toEqual({ table: null, why: 'setup' })
    // A campaign there that does not open to this player, seat asked for or not.
    sql.sqlite.query("update live_tables set kith_campaign_id = 'other' where id = ?").run(t.id)
    expect(await read()).toEqual({ table: null, why: 'unseated' })
  })

  it('the GM hides the Kith.town section for everyone and shows it again; a player may not', async () => {
    const { call, table } = world()
    const t = await table()
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
    expect((await call(RAE, 'PUT', `${t.id}/kith/hide/`, { hidden: true })).status).toBe(403)
    expect((await call(GM, 'PUT', `${t.id}/kith/hide/`, { hidden: 'yes' })).status).toBe(400)
    expect(
      (await (await call(GM, 'PUT', `${t.id}/kith/hide/`, { hidden: true })).json()) as object
    ).toEqual({ table: null, hidden: true, stop: true })
    // Hidden: nobody's page shows it, but the stop sign stays for whoever is at the table.
    for (const as of [GM, RAE])
      expect((await (await call(as, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
        table: null,
        hidden: true,
        stop: true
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
      await refusal(await call(GM, 'PUT', `${t.id}/kith/`, { link: 'https://example.com' }))
    ).toBe(KITH_REFUSALS.notALink)
    expect(await refusal(await call(GM, 'PUT', `${t.id}/kith/`, { link: 'nope1' }))).toBe(
      KITH_REFUSALS.notFound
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
      (await call(RAE, 'PUT', `${t.id}/kith/answer/`, { sessionId: 's9', intent: 'in' })).status
    ).toBe(409)
    expect(
      (await call(RAE, 'PUT', `${t.id}/kith/answer/`, { sessionId: 's1', intent: 'late' })).status
    ).toBe(400)
    await call(GM, 'PUT', `${t.id}/kith/`, { link: ' ' })
    expect((await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
      why: 'setup'
    })
  })

  it('with Kith unreachable or unbound, the table says so and plays on', async () => {
    const { call, table, kith } = world()
    const t = await table()
    await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    kith.state.up = false
    expect((await (await call(RAE, 'GET', `${t.id}/kith/`)).json()) as object).toEqual({
      table: null,
      why: 'away'
    })
    kith.state.up = true
    kith.state.odd = true
    const odd = await call(RAE, 'GET', `${t.id}/kith/`)
    expect(odd.status).toBe(200)
    expect((await odd.json()) as object).toEqual({ table: null, why: 'away' })
    kith.state.odd = false
    expect(
      (await (await call(RAE, 'GET', `${t.id}/kith/`, undefined, false)).json()) as object
    ).toEqual({ table: null, why: 'away' })
  })
})

describe('a table made here runs on Kith.town on its own', () => {
  it('asks Kith.town for its side, as its GM, while the table is not on Kith.town', async () => {
    const { call, kith, sql } = world()
    const boss = who('boss', '123456789012345678')
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(boss.accountId, boss.discordId)
    const open = () =>
      call(boss, 'POST', '', { campaignId: 'camp1', name: 'Marlowe', fear: 0, countdowns: [] })
    await open()
    expect(kith.state.asked).toEqual([
      { viewer: boss.discordId, body: { siteCampaignId: 'camp1', name: 'Marlowe' } }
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
      kith_campaign_id: 'c1'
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
      KITH_REFUSALS.cantTakeOff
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
      off: true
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
      (await (await call(GM, 'PUT', `${t.id}/kith/`, { link: null })).json()) as unknown
    ).toEqual({
      table: null
    })
    expect((await call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })).status).toBe(200)
  })

  it('only its GM takes it off', async () => {
    const { call, table } = world()
    const t = await table()
    expect((await call(RAE, 'PUT', `${t.id}/kith/`, { link: null, off: true })).status).toBe(403)
  })
})

describe('the Safety tab, which Kith.town keeps', () => {
  type Answered = { safety: { lines: { id: string; body: string }[]; runs: boolean } | null }
  const linked = async (kith = fakeKith()) => {
    const w = world(kith)
    const t = await w.table()
    await w.call(GM, 'PUT', `${t.id}/kith/`, { link: 'c1' })
    return { ...w, path: `${t.id}/kith/safety/` }
  }

  it('a player adds a line everyone in the campaign reads, and only its GM takes it off', async () => {
    const { call, path } = await linked()
    const body = 'Spiders'
    const added = (await (
      await call(RAE, 'POST', path, { act: 'add', kind: 'line', body })
    ).json()) as Answered
    expect(added.safety).toMatchObject({ runs: false, lines: [{ kind: 'line', body }] })
    const seen = (await (await call(GM, 'GET', path)).json()) as Answered
    expect(seen.safety).toMatchObject({ runs: true, lines: [{ body }] })
    const off = { act: 'remove', id: seen.safety?.lines[0]?.id }
    expect((await call(RAE, 'POST', path, off)).status).toBe(403)
    expect((await (await call(GM, 'POST', path, off)).json()) as unknown).toMatchObject({
      safety: { lines: [] }
    })
  })

  it('a long suggestion gets there, with no name unless they chose one', async () => {
    const { call, path, kith } = await linked()
    const body = '龍'.repeat(2000)
    expect((await call(RAE, 'POST', path, { act: 'suggest', body })).status).toBe(200)
    expect(kith.state.suggestions).toEqual([{ viewer: null, body }])
  })

  it('nobody outside the campaign has it, and nothing ill-formed is sent', async () => {
    const { call, path, kith } = await linked()
    expect((await call(KIT, 'GET', path)).status).toBe(404)
    const asked = kith.state.asks.length
    expect((await call(RAE, 'POST', path, { act: 'add', kind: 'line', body: ' ' })).status).toBe(
      400
    )
    expect(kith.state.asks).toHaveLength(asked)
  })

  it('a player Kith.town has never met is not told to sign in', async () => {
    const { call, path, kith } = await linked()
    const answer = kith.binding.fetch
    kith.binding.fetch = async (...args: Parameters<typeof answer>) => {
      const url = String(args[0] instanceof Request ? args[0].url : args[0])
      if (/\/(lines|conduct)/.test(url))
        return Response.json(
          { error: { code: 'unauthenticated', message: 'Sign in first.' } },
          { status: 401 }
        )
      return answer(...args)
    }
    const got = await call(RAE, 'GET', path)
    expect(got.status).toBe(404)
    expect((await got.json()) as unknown).toEqual({ errorMessage: KITH_REFUSALS.unmet })
  })

  it('says so when Kith.town is away, and has none for a campaign not there', async () => {
    const { call, path, kith } = await linked()
    kith.state.up = false
    const away = await call(RAE, 'GET', path)
    expect(away.status).toBe(503)
    expect((await away.json()) as unknown).toEqual({ errorMessage: KITH_REFUSALS.unreachable })
    const alone = world()
    const t = await alone.table()
    expect(
      (await (await alone.call(RAE, 'GET', `${t.id}/kith/safety/`)).json()) as unknown
    ).toEqual({ safety: null })
  })
})
