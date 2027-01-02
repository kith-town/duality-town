import { describe, expect, test } from 'bun:test'
import { contextOf, counterFor, countersAfter } from '../abilities'
import { type Character, derive, newCharacter, type Play } from '../character'
import {
  afterAction,
  boostsFor,
  conditionsOf,
  dropHybrid,
  endAtRest,
  standingDice,
  takeInstead
} from '../classPools'
import { find, pageOf } from '../data'
import { optionsFor } from '../hits'
import { heldFeatures } from '../party'
import { quickCharacter } from '../quick'
import { cardAsk } from '../rollAsks'

const GROUPS = [{ group: 'Any', items: ['Sailor', 'Scholar', 'Scout'] }]

/** The levels from 2 up, each taking the subclass card where asked. */
const make = (patch: Partial<Character>, play: Partial<Play> = {}, cards = 0): Character => {
  const c = newCharacter('c1')
  const level = { advancements: [{ kind: 'subclass' }] } as unknown as Character['levels'][number]
  return {
    ...c,
    traits: { agility: 2, strength: 2, finesse: 0, instinct: 1, presence: 0, knowledge: 2 },
    ...patch,
    levels: Array.from({ length: cards }, () => level),
    play: { ...c.play, ...play }
  }
}
const at = (c: Character, name: string) => {
  const f = heldFeatures(derive(c)).find(x => x.name === name)
  if (!f) throw new Error(`no ${name}`)
  return f
}
const keys = (c: Character) => boostsFor(c, derive(c), []).map(b => b.key)
const holding = (c: Character, held: Record<string, number>): Character => ({
  ...c,
  play: {
    ...c.play,
    counters: Object.fromEntries(Object.entries(held).map(([k, n]) => [at(c, k).owner, n]))
  }
})

test('a playtest entry cites its own file, and a random character is never one', () => {
  const summoner = find.class('summoner')
  const bard = find.class('bard')
  if (!summoner || !bard) throw new Error('both classes are in the Builder')
  expect(pageOf(summoner)).toBe('The Void: Summoner p.1')
  expect(pageOf(bard)).toBe(bard.source.page)
  for (let i = 0; i < 40; i++)
    expect(['summoner', 'blood-hunter']).not.toContain(quickCharacter('q', GROUPS).class ?? '')
  expect(quickCharacter('q', GROUPS, { class: 'summoner' }).class).toBe('summoner')
})

describe('the Summoner', () => {
  const necro = make({ class: 'summoner', subclass: 'necromancy' }, {}, 2)
  const theurge = make({ class: 'summoner', subclass: 'theurgy' }, {}, 2)

  test('counts each circle up to the level, and a Fourth Circle holds one', () => {
    const x = contextOf(derive(necro))
    const max = (name: string) => counterFor(at(necro, name), x)
    expect(max('First Circle — Fate Spirit')).toMatchObject({ label: 'Fate Spirit', max: 3 })
    expect(max('Fourth Circle — Death Knight')?.max).toBe(1)
    expect(counterFor(at(theurge, 'Hallowed Hope'), x)?.max).toBe(3)
  })

  test('Ghosts give +1 Evasion while there are any', () => {
    const plain = derive(necro).evasion?.value ?? 0
    const haunted = holding(necro, { 'Third Circle — Ghosts': 2 })
    expect(derive(haunted).evasion?.value).toBe(plain + 1)
  })

  test('an Angel is spent on Hopeful Strike, a d12 with an Archangel; a Death Knight stays', () => {
    const one = holding(theurge, { 'Second Circle — Angel': 2 })
    const [angel] = boostsFor(one, derive(one), [])
    expect(angel).toMatchObject({ key: 'angel', sides: 10, most: 1 })
    expect(Object.values(angel?.pay(one.play, 1).counters ?? {})).toEqual([1])
    const both = holding(theurge, { 'Second Circle — Angel': 1, 'Third Circle — Archangel': 1 })
    expect(boostsFor(both, derive(both), [])[0]?.sides).toBe(12)
    expect(keys(necro)).toEqual([])
    const knight = holding(necro, { 'Fourth Circle — Death Knight': 1 })
    expect(keys(knight)).toEqual(['knight'])
    expect(optionsFor(knight, derive(knight), 3).map(o => o.key)).toEqual(['bulwark'])
  })
})

describe('the Blood Hunter', () => {
  const lycan = (play: Partial<Play> = {}, cards = 0) =>
    holding(make({ class: 'blood-hunter', subclass: 'order-of-the-lycan' }, play, cards), {
      'Hybrid Form': 1
    })

  test('Crimson Rite adds a d4 for each tier', () => {
    const c = lycan()
    expect(boostsFor(c, derive(c), [])).toMatchObject([{ key: 'Crimson Rite', sides: 4, most: 1 }])
  })

  test('Hybrid Form adds its die to every action roll and to damage, larger with each card', () => {
    for (const [cards, sides] of [
      [0, 4],
      [1, 6],
      [2, 8]
    ] as const) {
      const c = lycan({}, cards)
      for (const on of ['action', 'attack', 'damage'] as const)
        expect(standingDice(c, derive(c), on)).toEqual([{ name: 'Hybrid Form', count: 1, sides }])
    }
  })

  test('a Hope gained in Hybrid Form marks a Stress, and the last Stress or a rest ends it', () => {
    const c = lycan({ stress: 1 })
    const d = derive(c)
    expect(afterAction(c, d, c.play, 'hope', 1).patch).toEqual({ stress: 2 })
    expect(afterAction(c, d, c.play, 'hope', 0).patch).toEqual({})
    const key = at(c, 'Hybrid Form').owner
    expect(dropHybrid(c, d, { stress: 2 })).toEqual({ stress: 2 })
    expect(dropHybrid(c, d, { stress: d.stress.value }).counters).toEqual({ [key]: 0 })
    expect(endAtRest(c, d).lines).toEqual(['Hybrid Form ended'])
  })

  test('Horror Honed keeps Vulnerable off until every Stress is marked', () => {
    const c = make(
      { class: 'blood-hunter', subclass: 'order-of-the-specter' },
      { conditions: ['Vulnerable'] },
      2
    )
    const d = derive(c)
    expect(conditionsOf(c, d)).toEqual([])
    const full = { ...c, play: { ...c.play, stress: d.stress.value } }
    expect(conditionsOf(full, derive(full))).toEqual(['Vulnerable'])
  })
})

test('Blood cards that hold tokens hold the Spellcast trait, and a long rest clears them', () => {
  const c = make({
    class: 'blood-hunter',
    subclass: 'order-of-the-lycan',
    cards: ['power-through-pain']
  })
  const d = derive(c)
  const held = heldFeatures(d)
  const card = held.find(f => f.owner === 'card:power-through-pain')
  if (!card) throw new Error('the card is held')
  const x = contextOf(d)
  expect(counterFor(card, x)).toMatchObject({ label: 'Tokens', max: 2 })
  for (const slug of ['viscous-form', 'bleeding-tree']) {
    const k = find.card(slug)
    if (!k) throw new Error(`no ${slug}`)
    expect(counterFor(k, x)).toMatchObject({ label: 'Tokens', max: 2 })
  }
  const counters = { [card.owner]: 2 }
  expect(countersAfter('short', held, [], counters, x).counters).toEqual(counters)
  expect(countersAfter('long', held, [], counters, x).counters[card.owner]).toBe(0)
})

test('a Favor taken instead of the Hope takes back the Stress it marked, and the form it ended', () => {
  const c = make({}, { hope: 3, stress: 6, counters: { form: 0 } })
  const favor = { key: 'favor', held: 1, max: 6 }
  expect(takeInstead(c.play, favor, 1, { key: 'form', ended: true })).toEqual({
    hope: 2,
    stress: 5,
    counters: { form: 1, favor: 2 }
  })
})

test('Blood cards roll the dice their text counts', () => {
  const d = derive(make({ class: 'blood-hunter', subclass: 'order-of-the-lycan' }))
  const dice = (slug: string) => {
    const k = find.card(slug)
    if (!k) throw new Error(`no ${slug}`)
    return cardAsk(k, d)?.dice
  }
  expect(dice('blood-spike')).toMatchObject([
    { count: 1, sides: 8, flat: 2, type: 'magic', proficient: true },
    { count: 1, sides: 10, flat: 2, type: 'magic', proficient: true }
  ])
  expect(dice('ichor-wave')).toMatchObject([{ sides: 10, type: 'magic', per: 'Hit Points marked' }])
  expect(dice('power-through-pain')).toBeUndefined()
})
