import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import type { KithBinding } from 'kithtown/client'
import { d1Sql } from 'kithtown/worker/d1'
import { testDatabase } from 'kithtown/worker/d1/testing'
import type { Identity } from '../auth/index'
import { handleCampaigns } from '../campaigns'
import { setUpOnKith } from '../kith'
import { renamed, tellNames } from '../kithName'
import { handleTables, type TableRoomStub, type TableRooms } from '../tables'

/** A campaign's name, which Kith.town holds (`src/server/kithName.ts`). */

const ORIGIN = 'https://duality.town'
const GM: Identity = {
  accountId: 'acct-gm',
  discordId: '111111111111111111',
  name: 'Morgan',
  avatarUrl: null,
  admin: false
}
const CAMPAIGN = 'camp-one'
const TABLE = 'tableone'

function world({ kithId = 'k1' as string | null, name = 'Marlowe', saved: has = true } = {}) {
  const db = testDatabase({ migrations: join(import.meta.dir, '../../../migrations') })
  const sql = d1Sql(db)
  const run = (q: string, ...b: (string | number | null)[]) => db.sqlite.query(q).run(...b)
  run(
    'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
    GM.accountId,
    GM.discordId
  )
  run(
    `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
     values (?, ?, ?, 'an-invite-long-enough', ?, 'Morgan', 0, ?)`,
    TABLE,
    GM.accountId,
    CAMPAIGN,
    name,
    kithId
  )
  if (has)
    run(
      'insert into campaigns (account_id, id, body, updated_at) values (?, ?, ?, 0)',
      GM.accountId,
      CAMPAIGN,
      JSON.stringify({ id: CAMPAIGN, version: 1, updatedAt: 0, name })
    )
  /** The GM's save landing, with nobody told yet. */
  const typed = (name: string) =>
    run("update campaigns set body = json_set(body, '$.name', ?)", name)
  const rooms: string[] = []
  const room: TableRooms = id =>
    new Proxy({} as TableRoomStub, {
      get: (_, method) => async (said: unknown) => {
        if (method === 'rename') rooms.push(`${id}: ${said}`)
      }
    })
  /** What Kith answers a rename with, and all it was sent. */
  const kith = { outcome: 'changed', status: 200, asked: [] as unknown[] }
  const binding: KithBinding = {
    fetch: async request => {
      kith.asked.push([new URL(request.url).pathname, await request.json()])
      return request.url.endsWith('/site-campaigns')
        ? Response.json({ campaignId: 'k9' }, { status: 201 })
        : Response.json({ outcome: kith.outcome }, { status: kith.status })
    }
  }
  const ask = (method: string, path: string, body?: object) =>
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: { origin: ORIGIN },
      body: body && JSON.stringify(body)
    })
  const campaigns = (method: string, path = '', body?: object) =>
    handleCampaigns(
      ask(method, `/api/campaigns/${path}`, body),
      sql,
      async () => GM,
      room,
      1,
      binding
    ) as Promise<Response>
  let at = 0
  const save = (typed: string) =>
    campaigns('PUT', `${CAMPAIGN}/`, { id: CAMPAIGN, version: 1, updatedAt: ++at, name: typed })
  const open = (typed: string) =>
    handleTables(
      ask('POST', '/api/tables/', { campaignId: CAMPAIGN, name: typed, fear: 0 }),
      sql,
      async () => GM,
      room,
      1,
      binding
    ) as Promise<Response>
  const shownName = async () =>
    (await sql.first<{ name: string }>('select name from live_tables where id = ?', TABLE))?.name
  const saved = async () => {
    const row = await sql.first<{ body: string; updated_at: number }>(
      'select body, updated_at from campaigns where id = ?',
      CAMPAIGN
    )
    return row && { ...JSON.parse(row.body), at: row.updated_at }
  }
  return { sql, run, typed, room, rooms, kith, campaigns, save, open, shownName, saved }
}

const CHANGED = '/v1/site-campaign-changed'

describe('a campaign renamed here', () => {
  it('has its new name once Kith.town has taken it, and tells it once', async () => {
    const { kith, save, shownName } = world()
    expect((await save(' Iron Coast ')).status).toBe(200)
    expect(await shownName()).toBe('Iron Coast')
    await save('Iron Coast')
    expect(kith.asked).toEqual([
      [CHANGED, { siteCampaignId: CAMPAIGN, campaignId: 'k1', name: 'Iron Coast' }]
    ])
  })

  it('keeps the old one while Kith.town is away, and asks again when the GM is back', async () => {
    const { kith, save, campaigns, shownName, saved } = world()
    kith.status = 503
    expect((await save('Iron Coast')).status).toBe(200)
    expect(await shownName()).toBe('Marlowe')
    // What the GM typed is theirs all the same.
    expect(await saved()).toMatchObject({ name: 'Iron Coast' })
    kith.status = 200
    await campaigns('GET')
    expect(await shownName()).toBe('Iron Coast')
  })

  it('goes alone where Kith.town has no campaign for it, or it was taken off', async () => {
    const none = world({ kithId: null })
    none.kith.outcome = 'none'
    await none.save('Iron Coast')
    expect(none.kith.asked).toEqual([[CHANGED, { siteCampaignId: CAMPAIGN, name: 'Iron Coast' }]])
    expect(await none.shownName()).toBe('Iron Coast')
    const off = world({ kithId: null })
    off.run(
      'insert into kith_off (account_id, campaign_id, off_at) values (?, ?, 0)',
      GM.accountId,
      CAMPAIGN
    )
    await off.save('Iron Coast')
    expect(off.kith.asked).toEqual([])
    expect(await off.shownName()).toBe('Iron Coast')
  })

  it('a campaign named after its players were invited gets its Kith.town side then', async () => {
    const { kith, save, shownName } = world({ kithId: null, name: '' })
    await save('  ')
    expect(kith.asked).toEqual([])
    kith.outcome = 'none'
    await save('Iron Coast')
    expect(await shownName()).toBe('Iron Coast')
    expect(kith.asked.at(-1)).toEqual([
      '/v1/site-campaigns',
      { siteCampaignId: CAMPAIGN, name: 'Iron Coast' }
    ])
  })

  it('opening its table again never sends the page’s own name, which may be an old one', async () => {
    const { kith, open, shownName } = world()
    expect(await (await open('Iron Coast')).json()).toMatchObject({ name: 'Marlowe' })
    expect(kith.asked).toEqual([])
    expect(await shownName()).toBe('Marlowe')
  })

  it('a name cut short for length is no new one', async () => {
    const long = `${'x'.repeat(79)} `
    const { kith, save } = world({ name: long })
    await save(long)
    expect(kith.asked).toEqual([])
  })

  it('is said to be gone when it was deleted while Kith.town was still making it', async () => {
    const { sql, run } = world({ kithId: null })
    const asked: string[] = []
    const binding: KithBinding = {
      fetch: async request => {
        asked.push(new URL(request.url).pathname.split('/').at(-1) ?? '')
        run('delete from live_tables')
        return Response.json(asked.length === 1 ? { campaignId: 'k9' } : { outcome: 'removed' })
      }
    }
    await setUpOnKith(sql, binding, GM, { id: TABLE })
    expect(asked).toEqual(['site-campaigns', 'site-campaign-gone'])
  })

  it('tells the name it has by then to the campaign Kith.town was still making', async () => {
    const { sql, run, kith } = world({ kithId: null })
    const binding: KithBinding = {
      fetch: async request => {
        kith.asked.push(await request.json())
        if (request.url.endsWith('/site-campaigns'))
          run("update live_tables set name = 'Iron Coast'")
        return Response.json({ campaignId: 'k9', outcome: 'changed' })
      }
    }
    await setUpOnKith(sql, binding, GM, { id: TABLE })
    expect(kith.asked).toEqual([
      { siteCampaignId: CAMPAIGN, name: 'Marlowe' },
      { siteCampaignId: CAMPAIGN, name: 'Iron Coast' }
    ])
  })
})

describe('a campaign renamed on Kith.town', () => {
  it('is renamed for its GM and players, and never told back', async () => {
    const { sql, room, rooms, kith, save, campaigns, shownName, saved } = world()
    await save('Marlowe')
    const before = await saved()
    const told = { kithCampaignId: 'k1', name: 'Iron Coast' }
    expect(await renamed(sql, room, told, 1)).toEqual({ ok: true })
    expect(await shownName()).toBe('Iron Coast')
    expect(new Set(rooms)).toEqual(new Set([`${TABLE}: Iron Coast`]))
    // Newer than every device's copy, and both of its dates agree.
    const now = await saved()
    expect(now).toMatchObject({ name: 'Iron Coast', version: 1 })
    expect(now.at).toBeGreaterThan(before.at)
    expect(now.updatedAt).toBe(now.at)
    await campaigns('GET')
    expect(kith.asked).toEqual([])
  })

  it('its own rename coming back does not undo what the GM typed since', async () => {
    const { sql, room, kith, save, saved } = world()
    await save('Iron')
    kith.status = 503
    await save('Iron Coast')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Iron' })
    expect(await saved()).toMatchObject({ name: 'Iron Coast' })
  })

  it('nor does one Kith.town took without saying so in time', async () => {
    const { sql, room, rooms, kith, save, campaigns, saved, shownName } = world()
    kith.status = 503
    await save('Iron')
    await save('Iron Coast')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Iron' })
    expect(await saved()).toMatchObject({ name: 'Iron Coast' })
    expect([await shownName(), rooms]).toEqual(['Iron', []])
    kith.status = 200
    await campaigns('GET')
    expect(await shownName()).toBe('Iron Coast')
  })

  it('two names typed close together are asked for one after the other', async () => {
    const { sql, typed, kith, save, shownName } = world()
    kith.status = 503
    await save('Iron')
    await save('Iron Coast')
    kith.asked.length = 0
    let finish = () => {}
    const slow: KithBinding = {
      fetch: async request => {
        kith.asked.push(((await request.json()) as { name: string }).name)
        if (kith.asked.length === 1) await new Promise<void>(done => (finish = done))
        return Response.json({ outcome: 'changed' })
      }
    }
    const first = tellNames(slow, sql, GM)
    while (kith.asked.length === 0) await new Promise(done => setTimeout(done, 1))
    typed('Iron Coast Rising')
    await tellNames(slow, sql, GM)
    expect(kith.asked).toEqual(['Iron Coast'])
    finish()
    await first
    expect(kith.asked).toEqual(['Iron Coast', 'Iron Coast Rising'])
    expect(await shownName()).toBe('Iron Coast Rising')
  })

  it('a difference from before this was kept is nobody’s rename', async () => {
    const { run, kith, campaigns, save } = world({ name: 'Iron' })
    await save('Marlowe')
    run('update live_tables set name_pending = null')
    kith.asked.length = 0
    await save('Marlowe')
    await campaigns('GET')
    expect(kith.asked).toEqual([])
  })

  it('changed back while Kith.town is asked, the change back is told too', async () => {
    const { sql, typed, kith, save, shownName } = world()
    await save('Marlowe')
    const back: KithBinding = {
      fetch: async request => {
        const { name } = (await request.json()) as { name: string }
        kith.asked.push(name)
        if (name === 'Iron') typed('Marlowe')
        return Response.json({ outcome: 'changed' })
      }
    }
    typed('Iron')
    await tellNames(back, sql, GM)
    expect(kith.asked).toEqual(['Iron', 'Marlowe'])
    expect(await shownName()).toBe('Marlowe')
  })

  it('a first copy from a device renames nothing Kith.town has already', async () => {
    const { kith, save, shownName } = world({ name: 'Iron Coast', saved: false })
    await save('Marlowe')
    expect(kith.asked).toEqual([])
    expect(await shownName()).toBe('Iron Coast')
  })

  it('linked while Kith.town is asked, it is asked again by its Kith.town id', async () => {
    const { sql, run, typed, kith, shownName } = world({ kithId: null })
    const linking: KithBinding = {
      fetch: async request => {
        const said = (await request.json()) as { campaignId?: string }
        kith.asked.push(said.campaignId)
        run("update live_tables set kith_campaign_id = 'k1'")
        return Response.json({ outcome: said.campaignId ? 'changed' : 'none' })
      }
    }
    typed('Iron')
    await tellNames(linking, sql, GM)
    expect(kith.asked).toEqual([undefined, 'k1'])
    expect(await shownName()).toBe('Iron')
  })

  it('an older name of its own, late in coming back, does not undo the newer one', async () => {
    const { sql, room, save, shownName } = world()
    await save('Iron')
    await save('Iron Coast')
    const late = { kithCampaignId: 'k1', name: 'Iron' }
    await expect(renamed(sql, room, late)).rejects.toThrow('just now')
    expect(await shownName()).toBe('Iron Coast')
    // Long after, it is somebody's new name for it on Kith.town.
    await renamed(sql, room, late, Date.now() + 60_000)
    expect(await shownName()).toBe('Iron')
  })

  it('told while Kith.town is being asked, it is told again after', async () => {
    const { sql, run, room } = world()
    run('update live_tables set name_pending = ?, name_asked_at = ?', 'Iron', 1000)
    const told = { kithCampaignId: 'k1', name: 'Dusk' }
    await expect(renamed(sql, room, told, 2000)).rejects.toThrow('just now')
  })

  it('a name Kith.town took without answering waits no more once it says so', async () => {
    const { sql, room, kith, save, campaigns } = world()
    await save('Marlowe')
    kith.status = 503
    await save('Iron')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Iron' })
    kith.status = 200
    kith.asked.length = 0
    await campaigns('GET')
    expect(kith.asked).toEqual([])
  })

  it('cut off half way, it is told again and never taken for the GM’s own', async () => {
    const { sql, room, kith, save, campaigns, saved, shownName } = world()
    await save('Marlowe')
    const down: TableRooms = () =>
      new Proxy({} as TableRoomStub, { get: () => () => Promise.reject(new Error('down')) })
    await expect(renamed(sql, down, { kithCampaignId: 'k1', name: 'Iron' })).rejects.toThrow('down')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Iron Coast' })
    await campaigns('GET')
    expect(kith.asked).toEqual([])
    expect([(await saved())?.name, await shownName()]).toEqual(['Iron Coast', 'Iron Coast'])
  })

  it('leaves a name being typed alone, spaces and all, when its own rename comes back', async () => {
    const { sql, room, rooms, save, saved } = world()
    await save('Iron ')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Iron' })
    expect((await saved())?.name).toBe('Iron ')
    expect(rooms).toEqual([])
  })

  it('linked while Kith.town is asked, it is asked again by its id there', async () => {
    const { sql, run, typed, kith } = world({ kithId: null })
    run("update live_tables set kith_asked_id = 'k9'")
    const linking: KithBinding = {
      fetch: async request => {
        kith.asked.push(((await request.json()) as { campaignId?: string }).campaignId)
        run("update live_tables set kith_campaign_id = 'k9'")
        return Response.json({ outcome: kith.asked.length === 1 ? 'none' : 'changed' })
      }
    }
    typed('Iron')
    await tellNames(linking, sql, GM)
    expect(kith.asked).toEqual([undefined, 'k9'])
  })

  it('linked before Kith.town’s answer came, a rename made meanwhile is told', async () => {
    const { sql, run, shownName } = world({ kithId: null })
    const asked: unknown[] = []
    const lost: KithBinding = {
      fetch: async request => {
        asked.push(await request.json())
        if (asked.length > 1) return Response.json({ outcome: 'changed' })
        run("update live_tables set name = 'Iron', kith_campaign_id = 'k9'")
        throw new Error('timed out')
      }
    }
    await setUpOnKith(sql, lost, GM, { id: TABLE }, 0)
    expect(asked[1]).toEqual({ siteCampaignId: CAMPAIGN, campaignId: 'k9', name: 'Iron' })
    expect(await shownName()).toBe('Iron')
  })

  it('a new table takes the saved name, not an old page’s', async () => {
    const { sql, run, open } = world({ kithId: null })
    run('delete from live_tables')
    run("update campaigns set body = json_set(body, '$.name', 'Iron Coast')")
    await open('Marlowe')
    expect(await sql.first('select name from live_tables')).toEqual({ name: 'Iron Coast' })
  })

  it('a name of odd spaces is none', async () => {
    const { sql, kith, save, shownName } = world()
    await save('\u00a0')
    expect(kith.asked).toEqual([])
    expect(await shownName()).toBe('Marlowe')
    expect(await sql.first('select name_pending as waits from live_tables')).toEqual({
      waits: null
    })
  })

  it('made on Kith.town while it is asked, it is asked again', async () => {
    const { sql, run, typed, kith } = world({ kithId: null })
    const making: KithBinding = {
      fetch: async request => {
        kith.asked.push(((await request.json()) as { name: string }).name)
        run("update live_tables set kith_asked_id = 'k9'")
        return Response.json({ outcome: kith.asked.length === 1 ? 'none' : 'changed' })
      }
    }
    typed('Iron')
    await tellNames(making, sql, GM)
    expect(kith.asked).toEqual(['Iron', 'Iron'])
  })

  it('brings the GM’s copy in line where the two differed from before', async () => {
    const { sql, run, room, typed, saved } = world()
    typed('Iron')
    run('update live_tables set name_pending = null')
    await renamed(sql, room, { kithCampaignId: 'k1', name: 'Marlowe' })
    expect(await saved()).toMatchObject({ name: 'Marlowe' })
    expect(await sql.first('select name_pending as waits from live_tables')).toEqual({
      waits: null
    })
  })

  it('refuses what is no name', async () => {
    const { sql, room } = world()
    await expect(renamed(sql, room, { kithCampaignId: 'k1', name: ' ' })).rejects.toThrow()
  })
})
