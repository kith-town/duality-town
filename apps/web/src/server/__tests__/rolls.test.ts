import { Database } from 'bun:sqlite'
import { expect, it } from 'bun:test'
import {
  type ClientMessage,
  MAX_ROLLS,
  ROLLS_PAGE,
  readClientMessage,
  type TableRoll
} from '../../table/protocol'
import { joined, rowOf } from '../../table/rolls'
import type { RoomSql } from '../table/room'
import { TableLogic } from '../table/room'

const roomSql = (): RoomSql => {
  const db = new Database(':memory:')
  return {
    exec: (q, ...b) => db.query(q).all(...b) as never[],
    transaction: fn => db.transaction(fn)()
  }
}

/** What a player's roll and answer do at the table, and what the GM does with them. */
function table() {
  const room = new TableLogic(roomSql())
  room.open({ id: 't', gm: { accountId: 'gm', name: 'Gee' }, name: 'M', fear: 2, countdowns: [] })
  room.seat({ accountId: 'rae', name: 'Rae' }, 1)
  let at = 100_000
  const say = (who: string, m: ClientMessage) => room.apply(who, m, ++at)
  const see = (who: string) => room.snapshot(who)
  return { room, say, see }
}
let n = 0
const roll = (fear: number, label = 'Agility'): ClientMessage => ({
  type: 'roll',
  id: `roll-${n++}`,
  roll: { who: 'Mira', label, result: '9 with Fear', detail: 'Hope 3 · Fear 6', tone: 'fear', fear }
})

it('shows a player’s roll to the table, and adds its Fear once when the GM takes it', () => {
  const t = table()
  expect(t.say('rae', roll(1))).toBe('changed')
  expect(t.see('rae')?.rolls).toMatchObject([{ who: 'Mira', fear: 1 }])
  expect(t.see('rae')?.fear).toBe(2)
  const id = t.see('gm')?.rolls?.[0]?.id ?? ''
  expect(t.say('rae', { type: 'took', id })).toBe('refused')
  expect(t.say('gm', { type: 'took', id })).toBe('changed')
  expect(t.say('gm', { type: 'took', id }), 'the other device').toBe('ignored')
  expect(t.see('rae')).toMatchObject({ fear: 3, rolls: [{ fear: 0 }] })
})

it('hears a roll sent twice once, so it posts once', () => {
  const t = table()
  const once = roll(0)
  expect(t.say('rae', once)).toBe('changed')
  expect(t.say('rae', once)).toBe('ignored')
  expect(t.see('gm')?.rolls?.length).toBe(1)
})

const labels = (rolls: readonly TableRoll[] = []) => rolls.map(one => one.label)

it('keeps every session’s rolls: the newest in the snapshot, the older ones a page at a time', () => {
  const t = table()
  const last = ROLLS_PAGE * 2
  for (let i = 0; i <= last; i++) t.say('rae', roll(1, `r${i}`))
  t.say('gm', { type: 'session' })
  const seen = t.see('gm')
  expect(seen?.rolls?.length).toBe(ROLLS_PAGE)
  expect(seen?.moreRolls).toBe(true)
  expect(seen?.rolls?.[0]).toMatchObject({ label: `r${last}`, player: 'Rae' })
  // Fear nobody added goes with its session.
  expect(seen?.rolls?.some(one => one.fear > 0)).toBe(false)

  const second = t.room.rollPage(seen?.rolls?.at(-1)?.id)
  expect([second.more, second.rolls[0]?.label]).toEqual([true, `r${last - ROLLS_PAGE}`])
  const third = t.room.rollPage(second.rolls.at(-1)?.id)
  expect([third.more, labels(third.rolls)]).toEqual([false, ['r0']])
  expect(t.room.rollPage('no such roll')).toEqual({ rolls: [], more: false })
})

it('lets go of the oldest past what it keeps', () => {
  const t = table()
  for (let i = 0; i < MAX_ROLLS + 5; i++) t.say('rae', roll(0, `r${i}`))
  const counted: string[] = []
  for (let page = t.room.rollPage(); ; page = t.room.rollPage(page.rolls.at(-1)?.id)) {
    counted.push(...labels(page.rolls))
    if (!page.more) break
  }
  expect([counted.length, counted.at(-1)]).toEqual([MAX_ROLLS, 'r5'])
})

it('names whoever rolled as they are called now, and forgets a deleted account’s', () => {
  const t = table()
  t.say('rae', roll(0))
  t.room.seat({ accountId: 'rae', name: 'Rae B' }, 2)
  expect(t.see('gm')?.rolls?.[0]?.player).toBe('Rae B')
  t.room.unseat('rae')
  expect(t.see('gm')?.rolls?.[0]).toMatchObject({ who: 'Mira', player: 'A former player' })
  expect(t.room.forgetRolls('rae')).toBe(true)
  expect(t.see('gm')?.rolls).toEqual([])
})

it('keeps the GM’s roll as the player’s, made by the GM, and forgets it with either', () => {
  for (const gone of ['gm', 'rae']) {
    const t = table()
    const { id, roll: said } = roll(1) as Extract<ClientMessage, { type: 'roll' }>
    expect(t.room.gmRolled('rae', 'rae', { id, roll: said }, 1)).toBe('refused')
    expect(t.room.gmRolled('gm', 'stranger', { id, roll: said }, 1)).toBe('refused')
    expect(t.room.gmRolled('gm', 'rae', { id, roll: said }, 1)).toBe('changed')
    expect(t.room.gmRolled('gm', 'rae', { id, roll: said }, 2)).toBe('ignored')
    const [kept] = t.see('rae')?.rolls ?? []
    expect(kept).toMatchObject({ who: 'Mira', player: 'Rae', byGm: true })
    expect(kept && rowOf(kept, false)).toMatchObject({ character: 'Mira', byGm: true })
    t.say('rae', roll(0))
    expect(t.see('rae')?.rolls?.[0]?.byGm).toBeUndefined()
    t.room.forgetRolls(gone)
    expect(t.see('rae')?.rolls?.length).toBe(gone === 'gm' ? 1 : 0)
  }
})

it('has a player out for twelve hours, until the GM says otherwise or they leave', () => {
  const { room } = table()
  const later = 11 * 3_600_000
  room.markOut('rae', true, 0)
  room.markOut('stranger', true, 0)
  expect([room.outToday('rae', later), room.outToday('stranger', later)]).toEqual([true, false])
  expect(room.outToday('rae', later + 3_600_000)).toBe(false)
  room.markOut('rae', false, later)
  expect(room.outToday('rae', later)).toBe(false)
  room.markOut('rae', true, 0)
  room.unseat('rae')
  room.seat({ accountId: 'rae', name: 'Rae' }, 1)
  expect(room.outToday('rae', later)).toBe(false)
})

it('lists older rolls under the room’s newest', () => {
  const at = (id: number, fear = 0): TableRoll => ({
    ...{ id: `${id}`, at: id, who: 'Mira', player: 'Rae', label: 'Agility', result: '9' },
    ...{ detail: '', tone: 'fear' as const, fear }
  })
  const read = { rolls: [at(3), at(2, 1), at(1)], more: true, session: 1 }
  const ids = (now: ReturnType<typeof joined>) => now?.rolls.map(one => one.id)
  const now = { rolls: [at(4), at(3)], moreRolls: true as const, session: 1 }
  expect(ids(joined(read, now))).toEqual(['4', '3', '2', '1'])
  expect(joined(read, now)?.rolls[2]?.fear).toBe(1)
  expect(joined(read, { ...now, session: 2 })?.rolls[2]?.fear).toBe(0)
  // Away long enough that some are in neither: they are read again.
  expect(joined(read, { ...now, rolls: [at(9), at(8)] })).toBeNull()
  expect(rowOf(at(2, 1), true)).toMatchObject({
    who: 'Rae',
    character: 'Mira',
    action: { label: '+1 Fear' }
  })
  expect(rowOf(at(2, 1), false).action).toBeUndefined()
})

it('reads only a whole roll', () => {
  const read = (m: unknown) => readClientMessage(JSON.stringify(m))
  const whole = roll(1)
  expect(read(whole)).toEqual(whole)
  expect(read(roll(9))).toBeNull()
  expect(read({ type: 'roll', roll: { who: 'x' } })).toBeNull()
})
