import { describe, expect, test } from 'bun:test'
import { type Character, derive, newCharacter, type Play } from '../character'
import { endAtRest } from '../classPools'
import {
  CONTACT_FACTS,
  cleanContacts,
  ELEMENTS,
  keptFields,
  mutagenBenefits,
  mutagenOf,
  ownedNames,
  picksAfterHit,
  SPHERES,
  TRANSCENDENCE,
  withPick
} from '../featurePicks'
import { settleHit } from '../hits'
import { withItem } from '../ItemPicker'
import { restSheet, takeRest } from '../rests'
import { characterSchema } from '../schema'
import { newSession } from '../sessions'
import { hybridDone, hybridOffers, partsFor, shapeOf, trimHybrid } from '../wilds'

/** `cards` levels up, each taking the next subclass card. */
const make = (patch: Partial<Character>, play: Partial<Play> = {}, cards = 0): Character => {
  const c = newCharacter('c1')
  const level = {
    advancements: [{ kind: 'subclass', tier: 1 }],
    card: null
  } as unknown as Character['levels'][number]
  return {
    ...c,
    traits: { agility: 2, strength: 1, finesse: 0, instinct: 1, presence: 0, knowledge: 2 },
    ...patch,
    levels: Array.from({ length: cards }, () => level),
    play: { ...c.play, ...play }
  }
}
const added = (a: Character, play: Partial<Play>) => {
  const [was, now] = [derive(a), derive({ ...a, play: { ...a.play, ...play } })]
  const by = (x: { value: number } | null, y: { value: number } | null) =>
    (y?.value ?? 0) - (x?.value ?? 0)
  return {
    agility: by(was.traits.agility, now.traits.agility),
    strength: by(was.traits.strength, now.traits.strength),
    evasion: by(was.evasion, now.evasion),
    armor: by(was.armorScore, now.armorScore),
    major: by(was.major, now.major),
    severe: by(was.severe, now.severe),
    proficiency: now.proficiency - was.proficiency
  }
}
const none = { agility: 0, strength: 0, evasion: 0, armor: 0, major: 0, severe: 0, proficiency: 0 }

test('every list of options is read from the book', () => {
  expect(ELEMENTS).toEqual(['Fire', 'Earth', 'Water', 'Air'])
  expect(keptFields('Elementalist')?.[0]?.options).toEqual([
    'Air',
    'Earth',
    'Fire',
    'Lightning',
    'Water'
  ])
  expect(TRANSCENDENCE.map(b => b.text)).toEqual([
    '+4 bonus to your Severe threshold',
    '+1 bonus to a character trait of your choice',
    '+1 bonus to your Proficiency',
    '+2 bonus to your Evasion'
  ])
  expect(CONTACT_FACTS).toHaveLength(5)
  expect(SPHERES).toHaveLength(24)
  const all = ['Mutagens', 'Improved Mutagens', 'Mastered Mutagens']
  expect(mutagenBenefits(all)).toHaveLength(9)
  expect(mutagenBenefits(['Mutagens']).map(b => b.name)).toEqual([
    'Celerity',
    'Durable',
    'Hunter’s Senses'
  ])
})

describe('a mutagen', () => {
  const mutant = (cards: number) =>
    make({ class: 'blood-hunter', subclass: 'order-of-the-mutant' }, {}, cards)
  const drunk = (...benefits: string[]) => ({
    picks: { Mutagens: ['+agility', '-strength', ...benefits] }
  })
  test('moves two traits and gives its benefit', () => {
    expect(added(mutant(0), drunk('Durable'))).toEqual({
      ...none,
      agility: 1,
      strength: -1,
      armor: 2
    })
  })
  test('gives two benefits with Volatile Toxins, and ±2 with Mastered Mutagens', () => {
    const c = mutant(2)
    const own = derive(c).proficiency
    expect(added(c, drunk('Rapidity', 'Steelflesh'))).toEqual({
      ...none,
      agility: 2,
      strength: -2,
      evasion: 1,
      major: own
    })
  })
  test('is none without its cards, its traits or a benefit it can have', () => {
    const owned = ownedNames(derive(mutant(0)))
    expect(mutagenOf(drunk('Rapidity'), owned)).toBeNull()
    expect(mutagenOf({ picks: { Mutagens: ['+agility', 'Durable'] } }, owned)).toBeNull()
    expect(mutagenOf(drunk('Celerity', 'Durable'), owned)?.benefits).toEqual(['Celerity'])
    expect(added(make({ class: 'bard' }), drunk('Durable'))).toEqual(none)
  })
  test('wears off at a rest', () => {
    const c = mutant(0)
    c.play = { ...c.play, picks: { ...drunk('Durable').picks, 'Lunar Phases': ['4'] } }
    const d = derive(c)
    const { patch, lines } = takeRest(c.play, restSheet(c, d, 'short'), 'short', [], () => 1)
    expect(patch.picks).toEqual({ 'Lunar Phases': ['4'] })
    expect(lines.join()).toContain('mutagen wore off')
    expect(endAtRest(mutant(0), d).patch.picks).toBeUndefined()
  })
})

describe('Channeling', () => {
  const warden = (cards: number) =>
    make({ class: 'druid', subclass: 'warden-of-the-elements' }, {}, cards)
  const on = (x: string) => ({ picks: { 'Elemental Incarnation': [x] } })
  test('counts Earth from the first card, Air and Fire from the last', () => {
    const own = derive(warden(0)).proficiency
    expect(added(warden(0), on('Earth'))).toEqual({ ...none, major: own, severe: own })
    expect(added(warden(0), on('Air'))).toEqual(none)
    expect(added(warden(2), on('Air'))).toEqual({ ...none, evasion: 1 })
    expect(added(warden(2), on('Fire'))).toEqual({ ...none, proficiency: 1 })
  })
  test('ends at Severe damage and no less', () => {
    const c = warden(0)
    c.play = { ...c.play, ...on('Fire') }
    expect(settleHit(c, derive(c), 3, false, []).patch.picks).toEqual({})
    expect(settleHit(c, derive(c), 2, false, []).patch.picks).toBeUndefined()
    expect(picksAfterHit({ picks: { 'Vital Ward': ['Magic'] } }, 2)).toEqual({ picks: {} })
  })
})

test('Transcendence counts the two benefits chosen', () => {
  const c = make({ class: 'sorcerer', subclass: 'elemental-origin' }, {}, 2)
  const on = (...x: string[]) => added(c, { picks: { Transcendence: x } })
  expect(on('severe', 'trait:agility')).toEqual({ ...none, severe: 4, agility: 1 })
  expect(on('proficiency', 'evasion')).toEqual({ ...none, proficiency: 1, evasion: 2 })
})

test('the moon is rolled as a session starts, and its phase counts', () => {
  const c = make({ class: 'witch', subclass: 'moon' }, {}, 2)
  const moon = (n: number) =>
    newSession(
      c,
      derive(c),
      [],
      () => 1,
      () => n
    )
  expect(added(c, moon(4))).toEqual({ ...none, major: 3, severe: 3 })
  expect(added(c, moon(6))).toEqual({ ...none, evasion: 1 })
  expect(derive({ ...c, play: { ...c.play, ...moon(2) } }).picked.damage).toEqual([
    { label: 'Waxing moon', value: 2 }
  ])
  const bard = make({ class: 'bard' })
  expect(newSession(bard, derive(bard), []).picks).toBeUndefined()
})

describe('a hybrid', () => {
  const made = {
    forms: ['pack-predator', 'winged-beast'],
    advantages: ['attack', 'sprint', 'scare', 'deceive'],
    features: ['pack-predator:Pack Hunting', 'winged-beast:Hollow Bones']
  }
  test('is made of lower-tier forms, and wears what was taken from them', () => {
    expect(partsFor('legendary-hybrid').every(b => b.tier <= 2)).toBe(true)
    expect(partsFor('mythic-hybrid').map(b => b.slug)).not.toContain('legendary-hybrid')
    expect(hybridDone('legendary-hybrid', made)).toBe(true)
    const shape = shapeOf('legendary-hybrid', null, made)
    expect(shape?.features.map(f => f.name)).toEqual(['Pack Hunting', 'Hollow Bones'])
    expect([...(shape?.advantages ?? [])].sort()).toEqual([...made.advantages].sort())
  })
  test('loses what came from a form put back', () => {
    const left = trimHybrid('legendary-hybrid', { ...made, forms: ['winged-beast'] })
    expect(left.features).toEqual(['winged-beast:Hollow Bones'])
    expect(left.advantages).not.toContain('attack')
    expect(hybridDone('legendary-hybrid', left)).toBe(false)
  })
  test('takes all there is where its forms share too much', () => {
    const o = hybridOffers('legendary-hybrid', ['stalking-arachnid', 'pouncing-predator'])
    expect(o.advantagesToTake).toBe(3)
  })
  test('an older save with nothing chosen still has its form', () => {
    expect(shapeOf('mythic-hybrid', null)?.features[0]?.name).toBe('Hybrid Features')
  })
})

test('an SRD item goes in the bag with its rules, and is counted up after', () => {
  const once = withItem([], 'Premium Bedroll', 'During downtime, you automatically clear a Stress.')
  expect(once).toEqual([
    { name: 'Premium Bedroll', note: 'During downtime, you automatically clear a Stress.', qty: 1 }
  ])
  expect(withItem(once, 'Premium Bedroll', '')[0]?.qty).toBe(2)
  expect(withItem([], 'Minor Health Potion', 'Clear 1d4 HP.')[0]?.note).toBe('')
})

test('the choices are saved as the schema has them', () => {
  const c = make(
    { picks: withPick({}, 'Dedicated', 2, 'Never leave a debt') },
    {
      picks: { Mutagens: ['+agility', '-strength', 'Durable'] },
      contacts: cleanContacts([{ id: 'a', name: ' Ivo ', useful: 'Opens doors' }, { id: 'b' }]),
      hybrid: { forms: [], advantages: [], features: [] }
    }
  )
  expect(c.picks?.Dedicated).toEqual(['', '', 'Never leave a debt'])
  expect(c.play.contacts).toEqual([{ id: 'a', name: 'Ivo', useful: 'Opens doors', fact: '' }])
  expect(characterSchema.parse(c)).toEqual(c)
})
