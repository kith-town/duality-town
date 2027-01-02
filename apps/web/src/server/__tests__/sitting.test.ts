import { describe, expect, it } from 'bun:test'
import type { SitePlay, ToldKith } from 'kithtown/kith/worker'
import type { ClientMessage } from '../../table/protocol'
import { TableLogic } from '../table/room'
import { QUIET_MS, Sittings } from '../table/sitting'
import { roomSql } from './db'

/** What the room tells Kith.town after the GM's "Start session". */

const MIN = 60_000
const DAY = 24 * 60 * MIN

function world() {
  const sql = roomSql()
  const room = new TableLogic(sql)
  room.open({ id: 't1', gm: { accountId: 'gm', name: 'Ash' }, name: 'T', fear: 0, countdowns: [] })
  room.seat({ accountId: 'rae', name: 'Rae' }, 0)
  const sittings = new Sittings(sql)
  const told: SitePlay[] = []
  let answer: ToldKith = 'told'
  return {
    sittings,
    told,
    answers: (next: ToldKith) => {
      answer = next
    },
    tell: (now: number) =>
      sittings.tell(play => {
        told.push(play)
        return Promise.resolve(answer)
      }, now),
    /** As the room's socket takes a message (`../table/durable.ts`). */
    says: (who: string, m: ClientMessage, now: number) => {
      const plays = sittings.isPlay(who, m)
      if (room.apply(who, m, now) === 'changed' && plays) sittings.played(who, now)
    }
  }
}
const marked = (hp: number, hope = 2, id = 'c1') =>
  ({
    type: 'character',
    character: { id, version: 1, name: 'Ash', play: { hp, stress: 0, armor: 0, hope } }
  }) as unknown as ClientMessage
const fear = (n: number): ClientMessage => ({ type: 'fear', fear: n })

describe('a sitting', () => {
  it('runs from the press to the last play, and is told once it has been quiet', async () => {
    const t = world()
    t.says('rae', marked(0), 0)
    t.sittings.start('gm', 10 * MIN)
    t.says('rae', marked(1), 30 * MIN)
    t.says('gm', fear(3), 100 * MIN)
    expect(await t.tell(101 * MIN)).toBe(100 * MIN + QUIET_MS)
    expect(t.told).toEqual([])
    expect(await t.tell(100 * MIN + QUIET_MS)).toBeNull()
    expect(t.told).toEqual([{ startsAt: 600, endsAt: 6000, who: ['gm', 'rae'] }])
    await t.tell(DAY)
    expect(t.told).toHaveLength(1)
  })

  it('is none where nobody but the GM played, or the button was only tried', async () => {
    const t = world()
    t.sittings.start('gm', 0)
    t.says('gm', fear(3), 60 * MIN)
    expect(await t.tell(DAY)).toBeNull()
    t.says('rae', marked(0), DAY)
    t.sittings.start('gm', DAY)
    t.says('rae', marked(1), DAY + MIN)
    expect(await t.tell(2 * DAY)).toBeNull()
    expect(t.told).toEqual([])
    expect(t.sittings.all()).toEqual([])
  })

  it('does not take a sheet opened, given Hope or swapped for somebody playing', () => {
    const t = world()
    t.sittings.start('gm', 0)
    t.says('rae', marked(0), MIN)
    t.says('rae', marked(0, 3), 2 * MIN)
    t.says('rae', marked(4, 3, 'c2'), 3 * MIN)
    expect(t.sittings.all()).toEqual([{ from: 0, to: 0, who: ['gm'] }])
  })

  it('goes on through a second press, which begins one nobody has played in again', () => {
    const t = world()
    t.says('rae', marked(0), 0)
    t.sittings.start('gm', 0)
    t.sittings.start('gm', 60 * MIN)
    expect(t.sittings.all()[0]?.from).toBe(60 * MIN)
    t.says('rae', marked(1), 70 * MIN)
    t.sittings.start('gm', 90 * MIN)
    expect(t.sittings.all()).toEqual([{ from: 60 * MIN, to: 90 * MIN, who: ['gm', 'rae'] }])
  })

  it('is told again while Kith.town is away, and kept for a campaign not linked yet', async () => {
    const t = world()
    t.says('rae', marked(0), 0)
    t.sittings.start('gm', 0)
    t.says('rae', marked(1), 60 * MIN)
    t.answers('away')
    expect(await t.tell(DAY)).toBe(DAY + 60 * MIN)
    t.answers('alone')
    // Back in two weeks, to drop it.
    expect(await t.tell(DAY)).toBe(14 * DAY + 60 * MIN + 1)
    expect(t.sittings.all()).toHaveLength(1)
    t.answers('told')
    await t.tell(2 * DAY)
    expect(t.told).toHaveLength(3)
    expect(t.sittings.all()).toEqual([])
  })

  it('is not lost to the next one while Kith.town has yet to hear of it', async () => {
    const t = world()
    t.says('rae', marked(0), 0)
    for (const day of [0, 1]) {
      t.sittings.start('gm', day * DAY)
      t.says('rae', marked(day + 1), day * DAY + 60 * MIN)
    }
    expect(await t.tell(DAY + 61 * MIN)).toBe(DAY + 60 * MIN + QUIET_MS)
    expect(t.told.map(play => play.startsAt)).toEqual([0])
    expect(await t.tell(2 * DAY)).toBeNull()
    expect(t.told.map(play => play.startsAt)).toEqual([0, 24 * 3600])
  })

  it('goes on while the GM marks sheets and gives Fear', () => {
    const t = world()
    t.says('rae', marked(0), 0)
    t.sittings.start('gm', 0)
    const hit = (marked(3) as { character: unknown }).character
    expect(t.sittings.marks('rae', hit)).toBe(true)
    t.sittings.played(null, 50 * MIN)
    expect(t.sittings.all()).toEqual([{ from: 0, to: 50 * MIN, who: ['gm'] }])
  })

  it('is dropped two weeks on, and forgets an account deleted', async () => {
    const t = world()
    t.says('rae', marked(0), 0)
    t.sittings.start('gm', 0)
    t.says('rae', marked(1), 60 * MIN)
    t.sittings.forget('rae')
    expect(t.sittings.all()[0]?.who).toEqual(['gm'])
    t.says('rae', marked(2), 61 * MIN)
    expect(await t.tell(20 * DAY)).toBeNull()
    expect(t.told).toEqual([])
  })
})
