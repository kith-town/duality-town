import { describe, expect, test } from 'bun:test'
import {
  type Character,
  clampPlay,
  classItems,
  damageRoll,
  derive,
  explain,
  gearMods,
  newCharacter,
  progress,
  setClass,
  setPrimary,
  setTrait,
  stepsDone,
  toggleCard,
  traitsLeft,
  UNARMED,
  UNARMORED,
} from '../character'
import { find } from '../data'

const build = (patch: Partial<Character>): Character => ({ ...newCharacter('t'), ...patch })

describe('traits', () => {
  test('a value from the pool is assigned, and a second click clears it', () => {
    let c = setTrait(newCharacter('t'), 'agility', 2)
    expect(c.traits.agility).toBe(2)
    expect(traitsLeft(c)).toEqual([1, 1, 0, 0, -1])
    c = setTrait(c, 'agility', 2)
    expect(c.traits.agility).toBeNull()
  })

  test('taking a value another trait holds swaps the two', () => {
    let c = setTrait(newCharacter('t'), 'agility', 2)
    c = setTrait(c, 'strength', -1)
    c = setTrait(c, 'strength', 2)
    expect(c.traits).toMatchObject({ strength: 2, agility: -1 })
  })

  test('a value the pool has twice can be held by two traits', () => {
    let c = setTrait(newCharacter('t'), 'agility', 1)
    c = setTrait(c, 'strength', 1)
    c = setTrait(c, 'finesse', 1)
    expect(Object.values(c.traits).filter((v) => v === 1)).toHaveLength(2)
    expect(c.traits.finesse).toBe(1)
  })
})

describe('choices', () => {
  test('a new class clears the subclass and cards of the old one', () => {
    const c = setClass(build({ class: 'bard', subclass: 'troubadour', cards: ['a', 'b'] }), 'rogue')
    expect(c).toMatchObject({ class: 'rogue', subclass: null, cards: [] })
  })

  test('a two-handed primary drops the secondary', () => {
    const c = setPrimary(build({ secondary: 'small-dagger' }), 'katana')
    expect(c.secondary).toBeNull()
    expect(setPrimary(build({ secondary: 'small-dagger' }), 'dagger').secondary).toBe(
      'small-dagger',
    )
  })

  test('a third card replaces the oldest', () => {
    let c = newCharacter('t')
    for (const s of ['a', 'b', 'c']) c = toggleCard(c, s)
    expect(c.cards).toEqual(['b', 'c'])
    expect(toggleCard(c, 'b').cards).toEqual(['c'])
  })

  test('every class has two class items', () => {
    for (const slug of ['assassin', 'druid', 'warlock', 'wizard'])
      expect(classItems(find.class(slug))).toHaveLength(2)
  })
})

describe('derive', () => {
  test('gear features are read for their flat bonuses', () => {
    expect(gearMods({ name: 'Barrier', text: '+2 to Armor Score; −1 to Evasion' })).toEqual([
      { target: 'armor', value: 2, label: 'Barrier' },
      { target: 'evasion', value: -1, label: 'Barrier' },
    ])
    expect(gearMods({ name: 'Paired', text: '+2 to primary weapon damage to targets' })).toEqual([])
  })

  test('Proficiency multiplies the dice, not the flat bonus', () => {
    expect(damageRoll('d8+1', 1)).toBe('1d8+1')
    expect(damageRoll('d8+d6', 2)).toBe('2d8+2d6')
  })

  test('a rogue in gambeson with the Simiah second feature', () => {
    const d = derive(
      build({ class: 'rogue', ancestry: 'elf', ancestry2: 'simiah', armor: 'gambeson-armor' }),
    )
    expect(d.evasion?.value).toBe(14)
    expect(explain(d.evasion ?? { value: 0, parts: [] })).toBe('12 Rogue, +1 Nimble, +1 Flexible')
    expect(d.ancestryName).toBe('Elf / Simiah')
    expect(d.ancestryFeatures.map((f) => f.name)).toEqual(['Quick Reactions', 'Nimble'])
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([6, 12, 3])
    expect([d.hp?.value, d.stress.value]).toEqual([6, 6])
  })

  test('the first feature of a Mixed Ancestry does not bring the second one’s bonus', () => {
    const d = derive(build({ class: 'rogue', ancestry: 'simiah', ancestry2: 'elf' }))
    expect(d.evasion?.value).toBe(12)
  })

  test('unarmored thresholds are level and twice level', () => {
    const d = derive(build({ class: 'bard', armor: UNARMORED }))
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([1, 2, 0])
  })

  test('subclass, ancestry and shield bonuses stack', () => {
    const d = derive(
      build({
        class: 'guardian',
        subclass: 'stalwart',
        ancestry: 'earthkin',
        armor: 'chainmail-armor',
        primary: 'broadsword',
        secondary: 'tower-shield',
      }),
    )
    // Chainmail 7/15 +1 level +1 Unwavering +1 Stoneskin; score 4 +1 Stoneskin +2 Barrier
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([10, 18, 7])
    // Guardian 9, −1 Heavy, −1 Barrier
    expect(d.evasion?.value).toBe(7)
  })

  test('extra slots: Giant, Human, Vengeance, School of War', () => {
    expect(
      derive(build({ class: 'wizard', subclass: 'school-of-war', ancestry: 'giant' })).hp?.value,
    ).toBe(7)
    expect(
      derive(build({ class: 'guardian', subclass: 'vengeance', ancestry: 'human' })).stress.value,
    ).toBe(8)
  })

  test('a Brawler with no weapon strikes barehanded', () => {
    const d = derive(build({ class: 'brawler', primary: UNARMED }))
    expect(d.primary).toMatchObject({ name: 'Brawler’s Strike', damage: '1d8+1d6' })
    expect(d.evasion?.value).toBe(11)
  })

  test('armor that lowers a trait shows on the trait', () => {
    const c = setTrait(build({ armor: 'scale-mail-armor' }), 'finesse', 2)
    expect(derive(c).traits.finesse?.value).toBe(1)
  })
})

describe('progress', () => {
  test('a new character has no step done, and story is never required', () => {
    const c = newCharacter('t')
    expect(stepsDone(c)).toBe(0)
    expect(Object.values(progress(c)).some(Boolean)).toBe(false)
  })

  test('marks never exceed the slots a rebuilt character has', () => {
    const c = build({ class: 'bard' })
    const marked = { ...c, play: { ...c.play, hp: 9, stress: 9, armor: 4 } }
    expect(clampPlay(marked).play).toMatchObject({ hp: 5, stress: 6, armor: 0 })
  })
})
