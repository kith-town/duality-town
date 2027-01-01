import { describe, expect, it } from 'bun:test'
import type { CampaignCopy } from 'kithtown/client'
import type { Identity } from '../auth/index'
import { forgetAccount } from '../auth/store'
import { kithOf } from '../kithTables'
import { giveUpTables } from '../tableClose'
import { wake } from '../tables'
import { GM, KIT, person, RAE, who, world } from './kithed'

/** Changes to a campaign, made on Kith.town first (`src/server/kithTables.ts`). */

async function linked() {
  const w = world()
  await w.save('Marlowe')
  const { id, invite = '' } = await w.open()
  await w.send({ players: [person(RAE.discordId)] })
  const copy = w.kith.state.copy as CampaignCopy
  const last = () => w.kith.state.changes.at(-1)
  /** Each change there is, as whoever makes it. */
  const change = {
    join: () => w.tables(KIT, 'POST', 'join/', { invite: copy.invite }),
    leave: () => w.tables(RAE, 'DELETE', `${id}/`),
    remove: () => w.tables(GM, 'DELETE', `${id}/seats/${RAE.accountId}/`),
    rename: () => w.tables(GM, 'PUT', `${id}/name/`, { name: ' Iron Coast ' }),
    invite: () => w.tables(GM, 'POST', `${id}/invite/`),
    close: () => w.tables(GM, 'DELETE', `${id}/`),
    delete: () => w.campaigns(GM, 'DELETE', 'camp1/')
  }
  return { ...w, id, invite, copy, last, change }
}
const message = async (res: Response) =>
  ((await res.json()) as { errorMessage: string }).errorMessage

describe('a change to a campaign on Kith.town', () => {
  it('is asked for there, as whoever makes it, and shows here at once', async () => {
    const { change, last, here, copy, kith } = await linked()
    expect((await change.join()).status).toBe(200)
    expect(last()).toEqual({ viewer: KIT.discordId, body: { change: 'join', invite: copy.invite } })
    expect(await here()).toMatchObject({
      seats: [KIT.accountId, RAE.accountId],
      room: { seats: [KIT.accountId, RAE.accountId] }
    })
    expect((await change.leave()).status).toBe(204)
    expect(last()).toEqual({ viewer: RAE.discordId, body: { change: 'leave' } })
    expect((await here())?.seats).toEqual([KIT.accountId])

    expect(await (await change.rename()).json()).toMatchObject({ name: 'Iron Coast' })
    expect(last()).toEqual({
      viewer: GM.discordId,
      body: { change: 'rename', name: 'Iron Coast' }
    })
    expect(await here()).toMatchObject({
      name: 'Iron Coast',
      saved: 'Iron Coast',
      room: { name: 'Iron Coast' }
    })

    const { invite } = (await (await change.invite()).json()) as { invite: string }
    expect(last()?.body).toEqual({ change: 'new-invite', replaces: copy.invite })
    expect([invite, invite === copy.invite]).toEqual([kith.state.copy?.invite ?? '', false])

    expect((await change.delete()).status).toBe(204)
    expect(last()?.body).toEqual({ change: 'delete' })
    expect(await here()).toBeNull()
  })

  it('takes a player off by their name there, with an account here or not', async () => {
    const { change, last, here, send, tables, id } = await linked()
    await change.remove()
    expect(last()?.body).toEqual({ change: 'remove', person: `p${RAE.discordId}` })
    expect((await here())?.seats).toEqual([])
    const lee = person('555555555555555555')
    await send({ players: [lee] })
    await tables(GM, 'DELETE', `${id}/seats/${encodeURIComponent(lee.person)}/`)
    expect(last()?.body).toEqual({ change: 'remove', person: lee.person })
  })

  it('takes this site’s own invite from before it was linked', async () => {
    const w = world()
    w.kith.state.up = false
    await w.save('Marlowe')
    const { invite } = await w.open()
    w.kith.state.up = true
    await w.open()
    expect((await w.tables(RAE, 'POST', 'join/', { invite })).status).toBe(200)
    expect(w.kith.state.changes).toEqual([{ viewer: RAE.discordId, body: { change: 'join' } }])
    // In it already, following the link again asks for nothing.
    expect((await w.tables(RAE, 'POST', 'join/', { invite })).status).toBe(200)
    expect(w.kith.state.changes).toHaveLength(1)
  })

  it('changes nothing while Kith.town is away, and says so', async () => {
    const { change, here, kith, sql } = await linked()
    const before = await here()
    kith.state.up = false
    for (const [name, make] of Object.entries(change)) {
      const res = await make()
      expect([name, res.status, await message(res)]).toEqual([
        name,
        503,
        'Kith.town can’t be reached, so nothing was changed. Try again in a few minutes.'
      ])
    }
    expect(await here()).toEqual(before)
    expect(await sql.all('select id from campaigns where deleted_at is not null')).toEqual([])
    kith.state.up = true
    expect((await change.leave()).status).toBe(204)
  })

  it('leaves everything else working meanwhile', async () => {
    const { kith, tables, save, open, id, here } = await linked()
    kith.state.up = false
    expect((await tables(RAE, 'GET')).status).toBe(200)
    expect((await tables(RAE, 'GET', `${id}/kith/`)).status).toBe(200)
    expect(await open()).toMatchObject({ name: 'Marlowe' })
    expect((await save('Marlowe', { notes: 'The bridge burns' })).status).toBe(200)
    expect((await here())?.saved).toBe('Marlowe')
  })

  it('changes nothing when Kith.town says no, or never finished answering', async () => {
    const { change, here, kith } = await linked()
    const before = await here()
    const fetch = kith.binding.fetch
    const answer = (status: number, code: string) => {
      kith.binding.fetch = async () =>
        Response.json({ error: { code, message: 'That campaign has ended.' } }, { status })
    }
    answer(409, 'conflict')
    const no = await change.join()
    expect([no.status, await message(no)]).toEqual([409, 'That campaign has ended.'])
    answer(500, 'internal')
    expect((await change.join()).status).toBe(504)
    expect(await here()).toEqual(before)
    // Done there all the same: the copy it sends has it.
    kith.binding.fetch = fetch
    expect((await change.join()).status).toBe(200)
  })

  it('seats somebody Kith.town has on it already, whose account here is new', async () => {
    const { sql, change, kith, here } = await linked()
    await change.join()
    await sql.run('delete from table_seats')
    // Kith changes nothing, and answers the copy held here.
    const same = kith.state.copy
    kith.binding.fetch = async () => Response.json({ outcome: 'done', copy: same })
    expect((await change.join()).status).toBe(200)
    expect((await here())?.seats).toContain(KIT.accountId)
  })

  it('shows a player nobody’s Discord id', async () => {
    const { send, tables, copy } = await linked()
    await send({ players: [...copy.players, person('555555555555555555', { name: 'Lee' })] })
    const seen = await (await tables(RAE, 'GET')).json()
    expect(seen).toMatchObject({ tables: [{ waiting: [{ name: 'Lee' }] }] })
    expect(JSON.stringify(seen)).not.toContain('555555555555555555')
  })

  it('says so when they are on its waiting list', async () => {
    const { change, kith, here, copy } = await linked()
    kith.binding.fetch = async () =>
      Response.json({ outcome: 'waitlisted', copy: { ...copy, number: copy.number + 1 } })
    const res = await change.join()
    expect([res.status, await message(res)]).toEqual([
      409,
      'The campaign is full, so you’re on its waiting list on Kith.town. It shows here once you have a seat.'
    ])
    expect((await here())?.seats).toEqual([RAE.accountId])
  })

  it('is this site’s own again once Kith.town has let it go', async () => {
    const { change, kith, here } = await linked()
    kith.state.copy = null
    expect((await change.rename()).status).toBe(409)
    expect((await here())?.name).toBe('Marlowe')
    expect((await change.rename()).status).toBe(200)
    expect(await here()).toMatchObject({ name: 'Iron Coast', room: { name: 'Iron Coast' } })
    expect((await change.delete()).status).toBe(204)
    expect(await here()).toBeNull()
  })

  it('links one from before copies first', async () => {
    const { sql, change, kith, here } = await linked()
    await sql.run('update kith_campaigns set link = null, copy = null, number = 0, settled = 0')
    kith.state.up = false
    expect((await change.leave()).status).toBe(503)
    expect((await here())?.seats).toEqual([RAE.accountId])
    kith.state.up = true
    // Kith.town's own are higher than any it sent before.
    if (kith.state.copy) kith.state.copy = { ...kith.state.copy, number: 7 }
    expect((await change.rename()).status).toBe(200)
    expect((await here())?.name).toBe('Iron Coast')
  })
})

describe('a campaign that is not on Kith.town', () => {
  it('changes here alone, and asks nothing of it', async () => {
    const w = world()
    const { sql, kith, tables, campaigns, here } = w
    kith.state.up = false
    await w.save('Marlowe')
    const { id, invite } = await w.open()
    await sql.run('insert or replace into kith_campaigns (id, let_alone) values (?, 1)', id)
    kith.state.asks.length = 0
    for (const one of [RAE, KIT])
      expect((await tables(one, 'POST', 'join/', { invite })).status).toBe(200)
    await tables(RAE, 'DELETE', `${id}/`)
    await tables(GM, 'DELETE', `${id}/seats/${KIT.accountId}/`)
    expect((await here())?.seats).toEqual([])
    const next = (await (await tables(GM, 'POST', `${id}/invite/`)).json()) as { invite: string }
    expect(next.invite).not.toBe(invite)
    expect((await tables(RAE, 'POST', 'join/', { invite })).status).toBe(404)
    await w.save('Iron Coast')
    expect(await here()).toMatchObject({ name: 'Iron Coast', saved: 'Iron Coast' })
    expect((await campaigns(GM, 'DELETE', 'camp1/')).status).toBe(204)
    expect(await here()).toBeNull()
    expect(kith.state.asks).toEqual([])
  })
})

describe('a campaign deleted before, though its table stayed', () => {
  const deleted = async () => {
    const w = await linked()
    await w.sql.run('update campaigns set deleted_at = 1')
    return w
  }

  it('is still its players’ to leave, and goes from Kith.town when it is closed', async () => {
    const { change, last, here } = await deleted()
    expect((await change.leave()).status).toBe(204)
    expect((await change.delete()).status).toBe(204)
    expect(last()?.body).toEqual({ change: 'delete' })
    expect(await here()).toBeNull()
  })

  it('goes from Kith.town with its GM’s account', async () => {
    const w = await deleted()
    expect(await giveUpTables({ ...w, kith: w.kith.binding }, GM)).toBeNull()
    expect(w.last()?.body).toEqual({ change: 'delete' })
    expect(await w.here()).toBeNull()
  })
})

describe('a campaign deleted before it is linked', () => {
  it('goes from Kith.town too, which made one for it', async () => {
    const { sql, kith, save, open, campaigns, here } = world()
    // As for a GM who never signed in there: no copy comes.
    const fetch = kith.binding.fetch
    kith.binding.fetch = async request =>
      request.url.endsWith('/site-campaigns') ? Response.json({ campaignId: 'c1' }) : fetch(request)
    await save('Marlowe')
    await open()
    expect(await sql.first('select asked_id as asked from kith_campaigns')).toEqual({
      asked: 'c1'
    })
    expect((await campaigns(GM, 'DELETE', 'camp1/')).status).toBe(204)
    expect(kith.state.gone).toEqual([{ viewer: GM.discordId, body: { campaignId: 'c1' } }])
    expect(await here()).toBeNull()
  })

  it('goes from Kith.town too, though it was answering just then', async () => {
    const { sql, kith, save, open } = world()
    const fetch = kith.binding.fetch
    kith.binding.fetch = async request => {
      const answer = await fetch(request)
      if (request.url.endsWith('/site-campaigns')) await sql.run('delete from live_tables')
      return answer
    }
    await save('Marlowe')
    await open()
    expect(kith.state.changes).toEqual([{ viewer: GM.discordId, body: { change: 'delete' } }])
    expect(kith.state.copy).toBeNull()
  })
})

describe('a campaign that has ended on Kith.town', () => {
  it('lets a player leave or be taken off here alone, and stay off', async () => {
    for (const how of ['leave', 'remove'] as const) {
      const { change, send, here, kith } = await linked()
      await send({ state: 'ended' })
      expect((await here())?.seats).toEqual([RAE.accountId])
      const asked = kith.state.changes.length
      expect((await change[how]()).ok).toBe(true)
      expect(kith.state.changes).toHaveLength(asked)
      expect(await here()).toMatchObject({ seats: [], room: { seats: [] } })
      // The copy still has them on it, and comes again, with somebody who joined as it ended.
      await send({ state: 'ended', players: [person(RAE.discordId), person(KIT.discordId)] })
      expect(await here()).toMatchObject({
        seats: [KIT.accountId],
        room: { seats: [KIT.accountId] }
      })
    }
  })
})

describe('a campaign’s name', () => {
  it('goes to Kith.town with the campaign’s first', async () => {
    const { save, open, kith, here } = world()
    await save('')
    await open('')
    expect(kith.state.asked).toEqual([])
    await save('Iron Coast')
    expect(kith.state.copy).toMatchObject({ name: 'Iron Coast' })
    expect(await here()).toMatchObject({ name: 'Iron Coast', saved: 'Iron Coast' })
  })

  it('is never changed by a save once it is there, which keeps the rest of it', async () => {
    const { save, here, kith } = await linked()
    const asked = kith.state.asks.length
    const res = await save('Iron Coast', { notes: 'The bridge burns' })
    expect(await res.json()).toMatchObject({ name: 'Marlowe', notes: 'The bridge burns' })
    expect(await here()).toMatchObject({ name: 'Marlowe', saved: 'Marlowe' })
    expect(kith.state.asks).toHaveLength(asked)
  })

  it('is its GM’s to change, and never blank', async () => {
    const { tables, id } = await linked()
    expect((await tables(RAE, 'PUT', `${id}/name/`, { name: 'Dusk' })).status).toBe(403)
    expect((await tables(GM, 'PUT', `${id}/name/`, { name: ' ' })).status).toBe(400)
    expect((await tables(KIT, 'PUT', `${id}/name/`, { name: 'Dusk' })).status).toBe(404)
  })
})

describe('deleting an account', () => {
  it('waits while Kith.town can’t let go of the campaigns it runs', async () => {
    const { sql, rooms, kith, open } = await linked()
    const deps = { sql, rooms, kith: kith.binding }
    kith.state.up = false
    expect(await giveUpTables(deps, GM)).toMatchObject({ status: 503 })
    expect(await giveUpTables(deps, RAE)).toBeNull()
    kith.state.up = true
    // With nobody at it to take it.
    await sql.run('delete from table_seats')
    expect(await giveUpTables(deps, GM)).toBeNull()
    expect(kith.state.copy).toBeNull()
    // Kept after all, it is linked again as its GM opens it.
    await open()
    expect(kith.state.copy).not.toBeNull()
    // Kith.town says they don’t run it there: nothing holds the account back.
    const no = { error: { code: 'forbidden', message: 'No.' } }
    const refusing = { fetch: async () => Response.json(no, { status: 403 }) }
    expect(await giveUpTables({ ...deps, kith: refusing }, GM)).toBeNull()
    expect(await giveUpTables(deps, who('nobody', '777777777777777777'))).toBeNull()
  })

  it('goes to its longest player on Kith.town as its GM’s account does', async () => {
    const { sql, rooms, kith, here, last, send, copy } = await linked()
    const deps = { sql, rooms, kith: kith.binding }
    await send({ players: [person(RAE.discordId), person(KIT.discordId)] })
    await sql.run('update table_seats set joined_at = 1 where account_id = ?', KIT.accountId)
    expect(await giveUpTables(deps, GM)).toBeNull()
    expect(last()).toEqual({
      viewer: GM.discordId,
      body: { change: 'hand-over', person: person(KIT.discordId).person }
    })
    expect(kith.state.copy?.link).toBe(copy.link)
    await forgetAccount(sql, GM.accountId)
    expect(await here()).toMatchObject({ gm: KIT.accountId, seats: [RAE.accountId] })
  })

  it('goes to a player here alone where Kith.town lets none of them take it', async () => {
    const { sql, rooms, kith, here, last } = await linked()
    const real = kith.binding.fetch
    const no = { error: { code: 'forbidden', message: 'No.' } }
    const binding = {
      fetch: async (request: Request) =>
        (await request.clone().text()).includes('hand-over')
          ? Response.json(no, { status: 403 })
          : real(request)
    }
    expect(await giveUpTables({ sql, rooms, kith: binding }, GM)).toBeNull()
    expect(last()?.body).toEqual({ change: 'delete' })
    await forgetAccount(sql, GM.accountId)
    expect(await here()).toMatchObject({ gm: RAE.accountId, seats: [], name: 'Marlowe' })
    // Its own from here, it is linked again as its new GM opens it.
    expect(await sql.all('select asked_id as asked from kith_campaigns')).toEqual([{ asked: null }])
  })

  it('goes to a player here where Kith.town had let it go already', async () => {
    const { sql, rooms, kith, here } = await linked()
    kith.state.copy = null
    expect(await giveUpTables({ sql, rooms, kith: kith.binding }, GM)).toBeNull()
    expect(await here()).toMatchObject({ gm: RAE.accountId, seats: [] })
  })
})

describe('handing a campaign to another GM', () => {
  const hand = (w: Awaited<ReturnType<typeof linked>>, as: Identity, to: string) =>
    w.tables(as, 'PUT', `${w.id}/gm/`, { accountId: to })

  it('changes it on Kith.town first, and leaves the old GM in it as a player', async () => {
    const w = await linked()
    w.kith.state.up = false
    expect((await hand(w, GM, RAE.accountId)).status).toBe(503)
    expect((await w.here())?.gm).toBe(GM.accountId)
    w.kith.state.up = true
    expect((await hand(w, RAE, RAE.accountId)).status).toBe(403)
    expect((await hand(w, GM, 'nobody')).status).toBe(409)
    const res = await hand(w, GM, RAE.accountId)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ role: 'player', gmName: 'rae' })
    expect(await w.here()).toMatchObject({
      gm: RAE.accountId,
      seats: [GM.accountId],
      saved: 'Marlowe',
      room: { gm: RAE.accountId, seats: [GM.accountId] }
    })
  })

  it('is done though its room did not hear, which follows as it is next opened', async () => {
    const w = await linked()
    const alone = { ...w, kith: undefined }
    await kithOf(alone).letGo(w.id)
    const down: typeof w.rooms = id =>
      new Proxy(w.rooms(id), {
        get: (room, is) =>
          is === 'ensure'
            ? () => Promise.reject(new Error('room down'))
            : room[is as keyof typeof room]
      })
    expect(
      await kithOf({ ...alone, rooms: down }).handOver(GM, w.id, RAE.accountId)
    ).toBeUndefined()
    const now = { gm: RAE.accountId, seats: [GM.accountId] }
    expect(await w.here()).toMatchObject({ ...now, room: { gm: GM.accountId } })
    await wake(w.sql, w.id, w.rooms)
    expect(await w.here()).toMatchObject({ ...now, room: now })
  })

  it('changes nothing where it could not be written', async () => {
    const w = await linked()
    const alone = { ...w, kith: undefined }
    await kithOf(alone).letGo(w.id)
    const full: typeof w.sql = {
      ...w.sql,
      run: (text, ...values) =>
        text.includes('update live_tables set owner_id')
          ? Promise.reject(new Error('database down'))
          : w.sql.run(text, ...values)
    }
    await expect(kithOf({ ...alone, sql: full }).handOver(GM, w.id, RAE.accountId)).rejects.toThrow(
      'database down'
    )
    const was = { gm: GM.accountId, seats: [RAE.accountId] }
    expect(await w.here()).toMatchObject({ ...was, room: was })
  })

  it('changes one that is this site’s own here', async () => {
    const w = await linked()
    await kithOf({ ...w, kith: undefined }).letGo(w.id)
    expect((await hand(w, GM, RAE.accountId)).status).toBe(200)
    expect(await w.here()).toMatchObject({
      gm: RAE.accountId,
      seats: [GM.accountId],
      saved: 'Marlowe',
      room: { gm: RAE.accountId, seats: [GM.accountId] }
    })
  })
})
