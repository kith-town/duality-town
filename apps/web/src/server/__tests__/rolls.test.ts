import { Database } from 'bun:sqlite'
import { expect, it } from 'bun:test'
import { type ClientMessage, MAX_ROLLS, readClientMessage } from '../../table/protocol'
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
  const say = (who: string, m: ClientMessage) => room.apply(who, m, ++at, () => `n${at}`)
  const see = (who: string) => room.snapshot(who, new Set())
  return { say, see }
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

it('keeps the last rolls of the session, newest first', () => {
  const t = table()
  for (let n = 0; n < MAX_ROLLS + 5; n++) t.say('rae', roll(0, `r${n}`))
  const kept = t.see('gm')?.rolls ?? []
  expect([kept.length, kept[0]?.label]).toEqual([MAX_ROLLS, `r${MAX_ROLLS + 4}`])
  t.say('gm', { type: 'session' })
  expect(t.see('gm')?.rolls).toEqual([])
})

it('tells the GM alone what the player did with a suggestion', () => {
  const t = table()
  const suggest = () => {
    t.say('gm', { type: 'suggest', to: 'rae', note: 'Mark a Stress' })
    return t.see('rae')?.suggestions[0]?.id ?? ''
  }
  t.say('rae', { type: 'resolve', id: suggest(), applied: true })
  t.say('rae', { type: 'resolve', id: suggest(), applied: false })
  const answers = () => t.see('gm')?.answers?.map(a => [a.to, a.applied])
  expect(answers(), 'newest first').toEqual([
    ['rae', false],
    ['rae', true]
  ])
  expect(t.see('rae')?.answers).toBeUndefined()
  t.say('gm', { type: 'resolve', id: suggest() })
  expect(answers()?.length, 'a withdrawn one leaves the others').toBe(2)
  t.say('gm', { type: 'session' })
  expect(answers()).toEqual([])
})

it('reads only a whole roll', () => {
  const read = (m: unknown) => readClientMessage(JSON.stringify(m))
  const whole = roll(1)
  expect(read(whole)).toEqual(whole)
  expect(read(roll(9))).toBeNull()
  expect(read({ type: 'roll', roll: { who: 'x' } })).toBeNull()
})
