import { afterEach, expect, it, setSystemTime } from 'bun:test'
import type { Identity } from '../auth/index'
import { handleGmSheet } from '../gmSheets'
import { kithOf } from '../kithTables'
import { GM, KIT, link, person, RAE, world } from './kithed'

/** A GM's rolls for a player who is out (`src/server/absence.ts`). */

const ORIGIN = 'https://duality.town'
const said = {
  who: 'Ash',
  label: 'Agility',
  result: '9 with Fear',
  detail: '',
  tone: 'fear',
  fear: 1
}

afterEach(() => void setSystemTime())

async function table() {
  const w = world()
  await w.save('Marlowe')
  const { id, invite } = await w.open()
  // Opening one links it: this one is its GM's own, from before that.
  await w.sql.run('delete from kith_campaigns')
  await w.tables(RAE, 'POST', 'join/', { invite })
  w.room(id).assign(RAE.accountId, { id: 'ash-1', version: 1, name: 'Ash', play: {} })
  const ask = async (me: Identity, way: string, body?: object, from = ORIGIN) => {
    const [method = '', about] = way.split(' ')
    const res = await handleGmSheet(
      new Request(`${ORIGIN}/api/tables/${id}/sheets/${RAE.accountId}/${about}/`, {
        method,
        headers: { origin: from },
        ...(body ? { body: JSON.stringify(body) } : {})
      }),
      w.sql,
      async () => me,
      w.rooms,
      w.at.now,
      w.kith.binding
    )
    return { status: res?.status, said: await res?.json().catch(() => null) }
  }
  const rolls = () => w.room(id).snapshot(GM.accountId)?.rolls
  return { ...w, id, ask, rolls }
}

it('rolls for a player the GM marked out, and not for one who is here', async () => {
  const { ask, rolls } = await table()
  expect((await ask(GM, 'GET out')).said).toEqual({ out: false, byHand: true })
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: said })).status).toBe(409)
  expect((await ask(GM, 'PUT out', { out: 'yes' })).status).toBe(400)
  expect((await ask(GM, 'PUT out', { out: true })).said).toEqual({ out: true, byHand: true })
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: { who: 'x' } })).status).toBe(400)
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: said })).status).toBe(200)
  expect(rolls()).toMatchObject([{ id: 'r1', player: RAE.name, byGm: true }])
  await ask(GM, 'PUT out', { out: false })
  expect((await ask(GM, 'POST roll', { id: 'r2', roll: said })).status).toBe(409)
  expect(rolls()?.length).toBe(1)
})

it('is the GM’s alone, from this site', async () => {
  const { ask, rolls } = await table()
  await ask(GM, 'PUT out', { out: true })
  for (const way of ['GET out', 'PUT out', 'POST roll']) {
    const body = way === 'GET out' ? undefined : { out: true, id: 'r1', roll: said }
    expect((await ask(RAE, way, body)).status).toBe(403)
    expect((await ask(KIT, way, body)).status).toBe(404)
  }
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: said }, 'https://x.test')).status).toBe(403)
  expect((await ask(GM, 'DELETE out')).status).toBe(405)
  expect(rolls()).toEqual([])
})

it('asks Kith.town for a campaign kept there, whatever was marked here', async () => {
  const { ask, rolls, sql, rooms, kith, id } = await table()
  await ask(GM, 'PUT out', { out: true })
  await link(sql, rooms, kith, id, { players: [person(RAE.discordId ?? '')] })
  // The session is a week away, so nobody is out of one being played.
  kith.state.intents.set(RAE.discordId ?? '', 'out')
  expect((await ask(GM, 'GET out')).said).toEqual({ out: false, byHand: false })
  expect((await ask(GM, 'PUT out', { out: true })).status).toBe(409)
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: said })).status).toBe(409)
  expect(rolls()).toEqual([])

  const side = await kithOf({ sql, rooms, kith: kith.binding }).side(GM, id)
  setSystemTime(new Date((side.table?.next?.startsAt ?? 0) * 1000))
  expect((await ask(GM, 'GET out')).said).toEqual({ out: true, byHand: false })
  expect((await ask(GM, 'POST roll', { id: 'r1', roll: said })).status).toBe(200)
  expect(rolls()).toMatchObject([{ player: RAE.name, byGm: true }])
})
