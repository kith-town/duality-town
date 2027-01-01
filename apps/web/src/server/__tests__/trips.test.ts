import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import type { Sql } from '../db'
import { handleTables, type TableRooms } from '../tables'
import { GM, KIT, person, who, world } from './kithed'

/**
 * How many times a request waits on the database or a room, one after another: from Sydney each is
 * a fifth of a second, so this is what a press costs there. Those asked at once count as one.
 */
function far(w: ReturnType<typeof world>) {
  let trips = 0
  let going: Promise<void> | undefined
  const trip = () => {
    going ??= new Promise(resolve => {
      setTimeout(() => {
        trips++
        going = undefined
        resolve()
      }, 3)
    })
    return going
  }
  const away = <T extends object>(target: T): T =>
    new Proxy(target, {
      get(on, name) {
        const value: unknown = Reflect.get(on, name)
        if (typeof value !== 'function') return value
        return async (...args: unknown[]) => {
          await trip()
          return value.apply(on, args)
        }
      }
    })
  const sql: Sql = away(w.sql)
  const rooms: TableRooms = id => away(w.rooms(id))
  const after: Promise<unknown>[] = []
  return async (me: Identity, method: string, path: string, body?: unknown) => {
    trips = 0
    const res = await handleTables(
      new Request(`https://duality.town/api/tables/${path}`, {
        method,
        headers: { origin: 'https://duality.town' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      }),
      sql,
      async () => me,
      rooms,
      Date.now(),
      w.kith.binding,
      work => void after.push(work)
    )
    const made = trips
    await Promise.all(after.splice(0))
    return { status: res?.status, trips: made }
  }
}

describe('a request from far away', () => {
  it('joins a campaign on Kith.town, however many play in it', async () => {
    const w = world()
    const crew = Array.from({ length: 6 }, (_, n) => who(`p${n}`, `40000000000000000${n}`))
    for (const one of crew) await w.signUp(one)
    await w.save('Marlowe')
    await w.open()
    await w.send({ players: crew.map(one => person(one.discordId)) })
    const invite = w.kith.state.copy?.invite
    const { status, trips } = await far(w)(KIT, 'POST', 'join/', { invite })
    expect(status).toBe(200)
    expect((await w.here())?.seats).toContain(KIT.accountId)
    expect(trips).toBeLessThanOrEqual(17)
  })

  it('takes a player who waits off before it answers', async () => {
    const w = world()
    await w.save('Marlowe')
    const { id } = await w.open()
    const late = person('500000000000000005')
    await w.send({ players: [late] })
    const waiting = async () =>
      (
        (await (await w.tables(GM, 'GET')).json()) as {
          tables: { waiting?: { person: string }[] }[]
        }
      ).tables[0]?.waiting
    const named = (await waiting())?.[0]?.person ?? ''
    expect(named).not.toBe('')
    const held: Promise<unknown>[] = []
    const res = await handleTables(
      new Request(`https://duality.town/api/tables/${id}/seats/${encodeURIComponent(named)}/`, {
        method: 'DELETE',
        headers: { origin: 'https://duality.town' }
      }),
      w.sql,
      async () => GM,
      w.rooms,
      Date.now(),
      w.kith.binding,
      work => void held.push(work)
    )
    expect(res?.status).toBe(204)
    expect(held).toEqual([])
    expect(await waiting()).toBeUndefined()
  })

  it('lists their campaigns', async () => {
    const w = world()
    await w.save('Marlowe')
    await w.open()
    expect(await far(w)(GM, 'GET', '')).toEqual({ status: 200, trips: 1 })
  })
})
