import { beforeEach, describe, expect, it } from 'bun:test'
import { type FakeKith, fakeKith } from 'kithtown/client/testing'
import { CampaignRefusal, type KithStart } from 'kithtown/kith/worker'
import type { Campaign } from '../../campaigns/campaign'
import type { Identity } from '../auth/index'
import { CAMPAIGNS_PATH, handleCampaigns } from '../campaigns'
import { kithOf } from '../kithTables'
import { handleTables, TABLES_PATH, type TableRoomStub } from '../tables'
import { testSql } from './db'
import { kithCalls, person } from './kithed'

/** Nobody starts a campaign here without Kith.town (`src/server/kithStart.ts`). */

const ORIGIN = 'https://duality.town'
const GM_DISCORD = '80351110224678912'
const who = (accountId: string, discordId: string): Identity => ({
  accountId,
  discordId,
  name: 'Rae',
  avatarUrl: null,
  admin: false
})
const RAE = who('acct-rae', GM_DISCORD)
const KIT = who('acct-kit', '80351110224678913')

/** The kit's words for why not. */
const says = (code: CampaignRefusal['code']) => new CampaignRefusal(code).message

let sql: ReturnType<typeof testSql>
let kith: FakeKith
let now: number

beforeEach(() => {
  now = Date.now() + 1000
  sql = testSql()
  kith = fakeKith({ campaignId: 'salt', name: 'The Salt Road', gm: GM_DISCORD })
  for (const one of [RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(one.accountId, one.discordId)
})

type Kith = FakeKith['binding']
/** Kith asking to link a campaign here, as Rae's. */
const adopt = (input: { siteCampaignId: string; kithCampaignId: string }) =>
  kithCalls(sql, rooms).link({ ...input, name: 'The Salt Road', gm: person(GM_DISCORD) })
const rooms = () => new Proxy({}, { get: () => async () => undefined }) as unknown as TableRoomStub
const request = (method: string, path: string, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { origin: ORIGIN },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
const call = async (
  method: string,
  path: string,
  body?: unknown,
  { me = RAE as Identity | null, binding = kith.binding as Kith } = {}
) => {
  const res = await handleCampaigns(
    request(method, `${CAMPAIGNS_PATH}/${path}`, body),
    sql,
    async () => me,
    rooms,
    now,
    binding
  )
  if (res === null) throw new Error('no answer')
  return res
}
const ask = async (on = {}) =>
  (await (await call('GET', 'start/', undefined, on)).json()) as KithStart
const link = (on = {}) => call('POST', 'start/', { link: true }, on)
const start = (kithCampaignId?: string, on = {}) => call('POST', 'start/', { kithCampaignId }, on)
const madeBy = async (res: Response) => ((await res.json()) as { campaign: Campaign }).campaign
const refusal = async (res: Response) => [
  res.status,
  ((await res.json()) as { errorMessage: string }).errorMessage
]
const campaigns = () => sql.all('select id from campaigns')

const forbidden: Kith = {
  fetch: async () => Response.json({ error: { code: 'forbidden' } }, { status: 403 })
}
/** Kith answers the list, then `status` to the first `times` picks. */
const picksAnswer = (status: number, times: number): Kith => {
  let left = times
  return {
    fetch: async sent => {
      if (sent.method === 'POST' && left > 0) {
        left--
        return Response.json({ error: { code: 'x', message: 'No.' } }, { status })
      }
      return kith.binding.fetch(sent)
    }
  }
}

describe('asking before a campaign', () => {
  const tables = [{ campaignId: 'salt', name: 'The Salt Road' }]

  it('says whether they are linked, and what they run on Kith.town; asking links nothing', async () => {
    expect(await ask()).toEqual({ linked: false, away: false, tables })
    expect(await ask()).toMatchObject({ linked: false })
    expect(await (await link()).json()).toEqual({ linked: true, away: false, tables })
    expect(await ask()).toMatchObject({ linked: true })
    expect(await ask({ me: KIT })).toEqual({ linked: false, away: false, tables: [] })
    expect((await call('GET', 'start/', undefined, { me: null })).status).toBe(401)
  })

  it('links nobody while Kith.town is away', async () => {
    kith.state.up = false
    expect(await (await link()).json()).toEqual({ linked: false, away: true, tables: [] })
    kith.state.up = true
    expect(await ask()).toMatchObject({ linked: false, away: false })
  })

  it('links and starts nothing for an account Kith.town doesn’t have, or has deleted', async () => {
    const unknown = [403, says('noAccount')]
    expect(await refusal(await link({ binding: forbidden }))).toEqual(unknown)
    await link()
    expect(await refusal(await start(undefined, { binding: forbidden }))).toEqual(unknown)
    expect(await campaigns()).toEqual([])
  })
})

describe('starting a campaign', () => {
  it('is refused before they link, and while Kith.town is away', async () => {
    expect(await refusal(await start())).toEqual([403, says('linkFirst')])
    await link()
    kith.state.up = false
    expect(await refusal(await start())).toEqual([503, says('startAway')])
    expect(await campaigns()).toEqual([])
    kith.state.up = true
    const { id, name } = await madeBy(await start())
    expect(name).toBe('')
    expect(await sql.all('select campaign_id, name from live_tables')).toEqual([
      { campaign_id: id, name: '' }
    ])
    // Kith.town makes its side once it has a name.
    expect(kith.state.asked).toEqual([])
    now += 1
    const named = { version: 1, id, name: 'Marlowe', updatedAt: now, createdAt: now }
    expect((await call('PUT', `${id}/`, named)).status).toBe(200)
    expect(kith.state.asked.at(-1)?.body).toMatchObject({ siteCampaignId: id, name: 'Marlowe' })
  })

  it('is made once for one press, though its answer got lost', async () => {
    await link()
    const press = () => call('POST', 'start/', { id: 'press-1' })
    expect((await madeBy(await press())).id).toBe('press-1')
    kith.state.up = false
    expect((await madeBy(await press())).id).toBe('press-1')
    expect(await campaigns()).toEqual([{ id: 'press-1' }])
    // Deleted since, the same press makes another.
    kith.state.up = true
    expect((await call('DELETE', 'press-1/')).status).toBeLessThan(300)
    const again = await madeBy(await press())
    expect(again.id).not.toBe('press-1')
    expect(await campaigns()).toContainEqual({ id: again.id })
    expect((await call('POST', 'start/', { id: 'No!' })).status).toBe(400)
  })

  it('takes the campaign they picked, noted on Kith.town first, by its name there', async () => {
    await link()
    const { id, name } = await madeBy(await start('salt'))
    expect(name).toBe('The Salt Road')
    expect(kith.state.asked[0]).toEqual({
      viewer: GM_DISCORD,
      body: { siteCampaignId: id, name: 'The Salt Road', campaignId: 'salt' }
    })
    // Asked for again once made, as Kith may have come for it too early.
    expect(kith.state.asked.at(-1)?.body).toMatchObject({ siteCampaignId: id, campaignId: 'salt' })
    // Picked again as its answer got lost, it is the same one, and it is offered no more.
    kith.state.free = false
    expect((await madeBy(await start('salt'))).id).toBe(id)
    expect(await sql.all('select name from live_tables')).toEqual([{ name: 'The Salt Road' }])
    expect(await ask()).toMatchObject({ tables: [] })
    const input = { siteCampaignId: id, kithCampaignId: 'salt' }
    expect(await adopt(input)).toMatchObject({ siteCampaignId: id })
  })

  it('gets a new one there when its pick can’t be linked any more', async () => {
    await link()
    const { id } = await madeBy(await start('salt', { binding: picksAnswer(503, 0) }))
    // As if no ask after the campaign was made had been answered, and the pick ended since.
    await sql.run('delete from kith_campaigns')
    kith.state.copy = null
    const [table] = await sql.all<{ id: string }>('select id from live_tables')
    const before = kith.state.asked.length
    const ended = picksAnswer(409, 1)
    await kithOf({ sql, rooms, kith: ended }).link(table?.id ?? '', { retry: 0 })
    expect(kith.state.asked.slice(before)).toMatchObject([
      { body: { siteCampaignId: id, name: 'The Salt Road' } }
    ])
    expect(kith.state.asked.at(-1)?.body).not.toHaveProperty('campaignId')
    expect(await sql.all('select * from kith_starts')).toEqual([])
  })

  it('makes nothing on one that isn’t theirs, or that Kith.town won’t take after all', async () => {
    await link({ me: KIT })
    const notFree = [409, says('notFree')]
    expect(await refusal(await start('salt', { me: KIT }))).toEqual(notFree)
    await link()
    expect(await refusal(await start('salt', { binding: picksAnswer(409, 9) }))).toEqual(notFree)
    expect(await campaigns()).toEqual([])
    expect(await sql.all('select * from kith_starts')).toEqual([])
  })

  it('makes nothing when Kith.town stumbles twice, and can be tried again', async () => {
    await link()
    const stumble = await start('salt', { binding: picksAnswer(503, 2) })
    expect(await refusal(stumble)).toEqual([503, says('startUnsure')])
    expect(await campaigns()).toEqual([])
    const kept = await sql.first<{ campaign_id: string }>(
      'select site_campaign_id as campaign_id from kith_starts'
    )
    const campaignId = kept?.campaign_id ?? ''
    // Noted all the same, so Kith offers it no more, and may come for it at once.
    kith.state.free = false
    expect(await ask()).toMatchObject({ tables: [{ campaignId: 'salt' }] })
    const input = { siteCampaignId: campaignId, kithCampaignId: 'salt' }
    await expect(adopt(input)).rejects.toThrow('link_failed')
    const taken: Kith = {
      fetch: async sent =>
        sent.method === 'POST' ? Response.json({ campaignId: 'salt' }) : kith.binding.fetch(sent)
    }
    expect((await madeBy(await start('salt', { binding: taken }))).id).toBe(campaignId)
    // Never tried again, it is offered only until Kith offers it itself.
    await start('salt', { binding: picksAnswer(503, 2) })
    now += 3 * 60 * 60_000
    expect(await ask()).toMatchObject({ tables: [] })
  })
})

describe('a campaign a device saves', () => {
  const saved = (createdAt: number) => ({
    id: 'abc12345',
    version: 1,
    name: 'Marlowe',
    updatedAt: createdAt,
    createdAt
  })

  it('is kept as before when it was made before linking was asked for', async () => {
    kith.state.up = false
    expect((await call('PUT', 'abc12345/', saved(5))).status).toBe(200)
  })

  it('made since, waits for the link and for Kith.town', async () => {
    const put = () => call('PUT', 'abc12345/', saved(now))
    expect(await refusal(await put())).toEqual([403, says('linkFirst')])
    await link()
    kith.state.up = false
    expect(await refusal(await put())).toEqual([503, says('startAway')])
    kith.state.up = true
    expect((await put()).status).toBe(200)
    // Saved, its later edits need nothing.
    kith.state.up = false
    now += 1
    expect((await put()).status).toBe(200)
  })

  it('never saved, takes no players either', async () => {
    const open = async (createdAt: number) => {
      const table = { campaignId: 'abc12345', name: 'A', createdAt, fear: 0, countdowns: [] }
      const asked = request('POST', TABLES_PATH, table)
      return (await handleTables(asked, sql, async () => RAE, rooms, now, kith.binding)) as Response
    }
    expect(await refusal(await open(now))).toEqual([403, says('linkFirst')])
    // Made before linking was asked for, and too large to be saved, say.
    expect((await open(5)).status).toBe(200)
  })
})
