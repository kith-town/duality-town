import { describe, expect, it } from 'bun:test'
import type { CampaignCopy } from 'kithtown/client'
import { type KithDeps, kithOf } from '../kithTables'
import { CHANNEL, GM, KIT, kithCalls, person, RAE, who, world } from './kithed'

/** This site's copy of a campaign Kith.town keeps (`src/server/kithTables.ts`). */

const rae = person(RAE.discordId)
const kit = person(KIT.discordId)

/** The GM's campaign, saved and open here, and linked. */
async function linked() {
  const w = world()
  await w.save('Marlowe')
  const { id } = await w.open()
  const copy = w.kith.state.copy as CampaignCopy
  expect(copy).toMatchObject({ siteCampaignId: 'camp1', name: 'Marlowe', players: [] })
  return { ...w, id, copy }
}

describe('a copy from Kith.town', () => {
  it('sets the name, the players and the room here, whole', async () => {
    const { send, here } = await linked()
    expect(await send({ name: 'Iron Coast', players: [rae, kit] })).toEqual({ number: 2 })
    expect(await here()).toEqual({
      gm: GM.accountId,
      name: 'Iron Coast',
      saved: 'Iron Coast',
      seats: [KIT.accountId, RAE.accountId],
      room: { gm: GM.accountId, name: 'Iron Coast', seats: [KIT.accountId, RAE.accountId] }
    })
    await send({ players: [kit] })
    expect(await here()).toMatchObject({ seats: [KIT.accountId], room: { seats: [KIT.accountId] } })
  })

  it('changes nothing when it is an older one, or comes twice', async () => {
    const { sql, rooms, send, here, kith, copy } = await linked()
    const newer = await send({ name: 'Iron Coast', players: [rae] })
    const now = await here()
    expect(await kithCalls(sql, rooms).campaign({ ...copy, name: 'Old' })).toEqual(newer)
    expect(await kithCalls(sql, rooms).campaign(kith.state.copy as CampaignCopy)).toEqual(newer)
    expect(await here()).toEqual(now)
  })

  it('is written again when it was cut short, until all of it is', async () => {
    const { sql, rooms, at, send, here, kith, id } = await linked()
    at.rooms = false
    await expect(send({ name: 'Iron Coast', players: [rae] })).rejects.toThrow('room down')
    const cut = await kithOf({ sql, rooms, kith: undefined }).held(id)
    expect(cut?.settled).toBeLessThan(cut?.number ?? 0)
    at.rooms = true
    expect(await kithCalls(sql, rooms).campaign(kith.state.copy as CampaignCopy)).toEqual({
      number: 2
    })
    expect(await here()).toMatchObject({ room: { name: 'Iron Coast', seats: [RAE.accountId] } })
    expect(await kithOf({ sql, rooms, kith: kith.binding }).check()).toBe(0)
  })

  it('gives one seat to somebody with two accounts here', async () => {
    const { sql, send, here, signUp } = await linked()
    await signUp(who('rae2', '444444444444444444'))
    await sql.run("update accounts set central_id = 'kith:k9' where account_id = 'acct-rae2'")
    await send({ players: [person(RAE.discordId, { accountId: 'k9' })] })
    expect((await here())?.seats).toHaveLength(1)
    // The one they sit with stays, whichever is found first.
    await sql.run("update table_seats set account_id = 'acct-rae2'")
    await send({ name: 'Iron Coast' })
    expect((await here())?.seats).toEqual(['acct-rae2'])
  })

  it('shows somebody with no account here as waiting, and seats them once they sign in', async () => {
    const { sql, rooms, tables, send, here, signUp } = await linked()
    const LEE = who('lee', '555555555555555555')
    await send({ players: [person(LEE.discordId, { name: 'Lee' })] })
    const list = async (as = GM) =>
      ((await (await tables(as, 'GET')).json()) as { tables: object[] }).tables
    expect((await here())?.seats).toEqual([])
    expect(await list()).toMatchObject([
      { waiting: [{ person: `p${LEE.discordId}`, name: 'Lee' }] }
    ])
    await signUp(LEE)
    expect(await list(LEE)).toMatchObject([{ role: 'player', name: 'Marlowe' }])
    expect((await here())?.seats).toEqual([LEE.accountId])
    expect((await list())[0]).not.toHaveProperty('waiting')
    await kithOf({ sql: sql, rooms: rooms, kith: undefined }).comeIn(LEE.accountId)
    expect((await here())?.seats).toEqual([LEE.accountId])
  })

  it('leaves the seat of somebody Kith.town can have no name for', async () => {
    const { sql, send, here, signUp, id } = await linked()
    await signUp(who('ahead', 'username:ash'))
    await sql.run(
      `insert into table_seats (table_id, account_id, joined_at) values (?, 'acct-ahead', 0)`,
      id
    )
    await send({ players: [] })
    expect((await here())?.seats).toEqual(['acct-ahead'])
  })

  it('says a campaign is gone when there is none here, and waits for one being made', async () => {
    const { sql, rooms, copy, campaigns } = await linked()
    const other = { ...copy, siteCampaignId: 'camp2', campaignId: 'c2' }
    expect(await kithCalls(sql, rooms).campaign(other)).toEqual({ gone: true })
    await sql.run(
      `insert into kith_starts (account_id, kith_campaign_id, site_campaign_id, name, picked_at)
       values (?, 'c2', 'camp2', 'Two', ?)`,
      GM.accountId,
      Date.now()
    )
    await expect(kithCalls(sql, rooms).campaign(other)).rejects.toThrow('send it again')
    expect((await campaigns(GM, 'DELETE', 'camp1/')).status).toBe(204)
    expect(await kithCalls(sql, rooms).campaign({ ...copy, number: 9 })).toEqual({ gone: true })
    await expect(kithCalls(sql, rooms).campaign({ ...copy, name: 4 } as never)).rejects.toThrow(
      'not a copy'
    )
  })

  it('ends this site’s own invite with the Kith.town one it changes', async () => {
    const { sql, tables, send, copy } = await linked()
    const own = (await sql.first<{ invite: string }>('select invite from live_tables'))?.invite
    const opens = async (code: unknown) => (await tables(RAE, 'GET', `join/${code}/`)).status
    expect([await opens(own), await opens(copy.invite)]).toEqual([200, 200])
    await send({ name: 'Iron Coast' })
    expect(await opens(own)).toBe(200)
    const next = 'a-new-code-of-kith-town'
    await send({ invite: next })
    expect([await opens(own), await opens(copy.invite), await opens(next)]).toEqual([404, 404, 200])
  })

  it('never touches the channel the GM picked here for its rolls', async () => {
    const { sql, send } = await linked()
    await sql.run(
      `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
       values ('77', '7', ?, 'camp1', 0)`,
      GM.accountId
    )
    const channels = async () =>
      (await sql.all<{ id: string }>('select channel_id as id from discord_channels')).map(
        c => c.id
      )
    await send({ channel: CHANNEL })
    expect((await channels()).sort()).toEqual([CHANNEL.channelId, '77'])
    await send({ channel: null })
    expect(await channels()).toEqual(['77'])
  })

  it('is not taken once Kith.town has let the campaign go, however late it comes', async () => {
    const { sql, rooms, copy, id } = await linked()
    await kithOf({ sql, rooms, kith: undefined }).letGo(id)
    expect(await kithCalls(sql, rooms).campaign({ ...copy, number: 9 })).toEqual({ gone: true })
    expect(await sql.all('select 1 from kith_campaigns where link is not null')).toEqual([])
    // Linked again by Kith.town, it is.
    const ask = { kithCampaignId: 'c1', siteCampaignId: 'camp1', name: 'M', gm: copy.gm }
    await kithCalls(sql, rooms).link(ask)
    expect(await kithCalls(sql, rooms).campaign({ ...copy, number: 10 })).toEqual({ number: 10 })
  })

  it('hides the campaign while it is hidden there', async () => {
    const { send, tables, at } = await linked()
    const listed = async () =>
      ((await (await tables(GM, 'GET')).json()) as { tables: unknown[] }).tables.length
    await send({ shown: false })
    expect([at.sentAway, await listed()]).toEqual([1, 0])
    await send({ shown: true })
    expect(await listed()).toBe(1)
  })
})

describe('a campaign with a new GM', () => {
  it('moves to them here with everything kept for it, its old GM a player', async () => {
    const { sql, send, here, tables, campaigns } = await linked()
    await send({ players: [rae], channel: CHANNEL })
    await sql.run(
      `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
       values ('77', '7', ?, 'camp1', 0)`,
      GM.accountId
    )
    const gm = person(GM.discordId)
    await send({ gm: rae, players: [gm] })
    expect(await here()).toEqual({
      gm: RAE.accountId,
      name: 'Marlowe',
      saved: 'Marlowe',
      seats: [GM.accountId],
      room: { gm: RAE.accountId, name: 'Marlowe', seats: [GM.accountId] }
    })
    expect(await sql.all('select distinct account_id as id from discord_channels')).toEqual([
      { id: RAE.accountId }
    ])
    const mine = async (as: typeof GM) => (await (await campaigns(as, 'GET', '')).json()) as object
    expect(await mine(RAE)).toMatchObject({ campaigns: [{ id: 'camp1' }], deleted: [] })
    expect(await mine(GM)).toEqual({ campaigns: [], deleted: ['camp1'] })
    // An old page of theirs opens no second one.
    const body = { campaignId: 'camp1', name: 'Marlowe', createdAt: 5, fear: 0, countdowns: [] }
    expect((await tables(GM, 'POST', '', body)).status).toBe(410)
    // And back again.
    await send({ gm, players: [rae] })
    expect(await here()).toMatchObject({ gm: GM.accountId, seats: [RAE.accountId] })
    expect(await mine(GM)).toMatchObject({ campaigns: [{ id: 'camp1' }], deleted: [] })
  })

  it('makes them an account when they have none here', async () => {
    const { sql, send, here } = await linked()
    await send({ gm: person('666666666666666666', { name: 'Ash' }), players: [] })
    const now = await here()
    expect(now?.saved).toBe('Marlowe')
    expect(
      await sql.first('select discord_id as id from accounts where account_id = ?', now?.gm ?? '')
    ).toEqual({ id: '666666666666666666' })
  })
})

describe('Kith.town asking to link', () => {
  const ask = { kithCampaignId: 'c7', name: 'Dusk', gm: person(GM.discordId) }

  it('says what is here of the campaign it names', async () => {
    const w = world()
    w.kith.state.up = false
    await w.save('Marlowe')
    const { invite } = await w.open()
    await w.tables(RAE, 'POST', 'join/', { invite })
    expect(await kithCalls(w.sql, w.rooms).link({ ...ask, siteCampaignId: 'camp1' })).toEqual({
      ok: true,
      siteCampaignId: 'camp1',
      name: 'Marlowe',
      url: 'https://duality.town/campaigns/g/camp1/',
      takes: 12,
      players: [{ person: RAE.discordId, name: 'rae' }]
    })
    // Named or not, it is the same one from then on.
    expect(await kithCalls(w.sql, w.rooms).link(ask)).toMatchObject({ siteCampaignId: 'camp1' })
  })

  it('makes one for a campaign that is new here', async () => {
    const { sql, rooms, here } = world()
    const made = await kithCalls(sql, rooms).link(ask)
    expect(made).toMatchObject({ name: 'Dusk', takes: 12, players: [] })
    expect(await here()).toMatchObject({ gm: GM.accountId, name: 'Dusk', saved: 'Dusk' })
    await expect(kithCalls(sql, rooms).link({ ...ask, name: '' })).resolves.toMatchObject({
      ok: false
    })
  })
})

describe('the nightly check', () => {
  it('finds nothing when all is as Kith.town has it, or it is away', async () => {
    const { sql, rooms, kith, send } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    const deps: KithDeps = { sql, rooms, kith: kith.binding }
    expect(await kithOf(deps).check()).toBe(0)
    kith.state.up = false
    expect(await kithOf(deps).check()).toBe(0)
  })

  it('puts right what differs, and counts it', async () => {
    const { sql, rooms, kith, send, here, copy } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    const deps: KithDeps = { sql, rooms, kith: kith.binding }
    await sql.run('delete from table_seats')
    expect(await kithOf(deps).check()).toBe(1)
    expect((await here())?.seats).toEqual([RAE.accountId])
    // One that never got here.
    kith.state.copy = { ...copy, number: 8, name: 'Dusk' }
    expect(await kithOf(deps).check()).toBe(1)
    expect((await here())?.name).toBe('Dusk')
    // Linked no more, it is this site's own.
    kith.state.copy = null
    expect(await kithOf(deps).check()).toBe(1)
    expect(await sql.first('select kith_campaign_id as on_kith from kith_campaigns')).toEqual({
      on_kith: null
    })
    expect(await kithOf(deps).check()).toBe(0)
  })
})
