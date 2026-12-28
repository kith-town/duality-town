import { describe, expect, it } from 'bun:test'
import type { TableRoomStub, TableRooms } from '../tables'
import { testSql } from './db'
import { GM, kithCalls, person, RAE, world } from './kithed'

/** What this site makes for a campaign started on Kith.town (`src/server/kithTables.ts`); the steps are the kit's. */

const ASK = { kithCampaignId: 'c1', name: 'The Hollow Crown', gm: person(GM.discordId) }

function bare() {
  const sql = testSql()
  const opened: unknown[] = []
  const rooms: TableRooms = () =>
    ({ ensure: async (init: unknown) => void opened.push(init) }) as unknown as TableRoomStub
  return { sql, opened, calls: kithCalls(sql, rooms) }
}

describe('a campaign started on Kith.town', () => {
  it('gets an account for its GM, a saved campaign, its live table and an open room', async () => {
    const { sql, opened, calls } = bare()
    const made = await calls.link({ ...ASK, gm: { ...ASK.gm, name: 'Morgan' } })
    if (!made.ok) throw new Error(made.refusal)
    expect(made.siteCampaignId).toMatch(/^[a-z0-9-]{4,40}$/)
    expect(made).toMatchObject({
      name: 'The Hollow Crown',
      url: `https://duality.town/campaigns/g/${made.siteCampaignId}/`,
      takes: 12,
      players: []
    })
    const saved = await sql.first<{ body: string }>('select body from campaigns')
    expect(JSON.parse(saved?.body ?? '')).toMatchObject({
      version: 1,
      id: made.siteCampaignId,
      name: 'The Hollow Crown'
    })
    expect(await sql.first('select campaign_id, gm_name from live_tables')).toEqual({
      campaign_id: made.siteCampaignId,
      gm_name: 'Morgan'
    })
    expect(opened).toMatchObject([{ name: 'The Hollow Crown', gm: { name: 'Morgan' } }])
  })

  it('links one kept only on its GM’s device, and writes nothing of it', async () => {
    const { sql, rooms, kith, open } = world()
    kith.state.up = false
    await open()
    await sql.run('delete from campaigns')
    expect(await kithCalls(sql, rooms).link({ ...ASK, siteCampaignId: 'camp1' })).toMatchObject({
      ok: true,
      siteCampaignId: 'camp1'
    })
    expect(await sql.all('select * from campaigns')).toEqual([])
  })

  it('refuses one that is deleted or somebody else’s, and an account that is full', async () => {
    const { sql, rooms, kith, save, open } = world()
    kith.state.up = false
    await save('Marlowe')
    await open()
    const calls = kithCalls(sql, rooms)
    const mine = { ...ASK, siteCampaignId: 'camp1' }
    expect(await calls.link({ ...mine, gm: person(RAE.discordId) })).toMatchObject({ ok: false })
    await sql.run('update campaigns set deleted_at = 1')
    expect(await calls.link(mine)).toMatchObject({ ok: false })
    for (let i = 0; i < 100; i++)
      await sql.run(
        "insert into campaigns (account_id, id, body, updated_at) values (?, ?, '{}', 0)",
        GM.accountId,
        `c-${i}`
      )
    expect(await calls.link(ASK)).toEqual({
      ok: false,
      refusal: 'An account holds 100 campaigns at most'
    })
  })
})
