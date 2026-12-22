import { expect, test } from 'bun:test'
import { type Character, derive, newCharacter, type Play } from '../character'
import { rollPicks } from '../rollPicks'

const make = (patch: Partial<Character>, play: Partial<Play> = {}): Character => {
  const c = newCharacter('c1')
  return {
    ...c,
    traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 2, knowledge: -1 },
    ...patch,
    play: { ...c.play, ...play }
  }
}
const groups = (c: Character) => {
  const { above, below } = rollPicks(c, derive(c))
  return Object.fromEntries([...above, ...below].map(g => [g.name, g.picks]))
}
const names = (c: Character) =>
  Object.fromEntries(Object.entries(groups(c)).map(([k, v]) => [k, v.map(p => p.name)]))

test('a wizard attacks with a staff, casts its grimoires and has nothing else to roll', () => {
  const c = make({
    class: 'wizard',
    subclass: 'school-of-war',
    primary: 'greatstaff',
    cards: ['book-of-ava', 'book-of-illiat']
  })
  expect(names(c)).toEqual({ Attack: ['Greatstaff'], Cast: ['Book of Ava', 'Book of Illiat'] })
  expect(groups(c).Attack?.[0]).toMatchObject({ note: 'Very Far, 1d6 magic', value: '−1' })
  expect(groups(c).Cast?.[0]?.note).toBe('Power Push, Tava’s Armor, Ice Spike')
})

test('an ability is used, not cast', () => {
  const c = make({ class: 'warrior', cards: ['whirlwind', 'reckless'] })
  expect(names(c).Cast).toBeUndefined()
})

test('the moment’s own rolls come first: Prayer Dice, and a death move until one is made', () => {
  const seraph = { class: 'seraph', subclass: 'winged-sentinel', primary: 'longsword' }
  expect(names(make(seraph))['Called for now']).toEqual(['Prayer Dice'])
  const down = make(seraph, { hp: 99, prayer: [2] })
  expect(names(down)['Called for now']).toEqual(['A death move'])
  const moved = make(seraph, { hp: 99, prayer: [2], death: { line: 'Avoid Death', final: true } })
  expect(names(moved)['Called for now']).toBeUndefined()
})

test('a feature that can’t be paid for says why', () => {
  const warlock = { class: 'warlock', subclass: 'pact-of-the-endless' }
  const of = (play: Partial<Play>) => groups(make(warlock, play))['Your features']?.[0]?.off
  expect(of({})).toBeUndefined()
  expect(of({ counters: { 'class:Favor': 0 } })).toBe('No Favor held')
})
