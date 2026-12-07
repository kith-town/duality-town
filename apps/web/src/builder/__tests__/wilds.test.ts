import { describe, expect, test } from 'bun:test'
import { type Character, clampPlay, derive, newCharacter } from '../character'
import {
  basesFor,
  companionSheet,
  formsFor,
  newCompanion,
  openTraining,
  shapeOf,
  stepDie,
  transformCost,
} from '../wilds'

const druid = (patch: Partial<Character['play']> = {}, levels = 0): Character => {
  const c = newCharacter('t')
  return {
    ...c,
    class: 'druid',
    subclass: 'warden-of-the-elements',
    traits: { agility: 1, strength: 0, finesse: 1, instinct: 2, presence: 0, knowledge: -1 },
    levels: Array.from({ length: levels }, () => ({ advancements: [], card: null })),
    play: { ...c.play, ...patch },
  }
}

describe('beastform', () => {
  test('forms are offered up to the character’s tier', () => {
    expect(formsFor(1).every((b) => b.tier === 1)).toBe(true)
    expect(formsFor(1)).toHaveLength(6)
    expect(formsFor(4)).toHaveLength(24)
  })

  test('a form adds its trait bonus, Evasion and attack to the sheet', () => {
    const plain = derive(druid())
    const d = derive(druid({ beastform: 'agile-scout' }))
    expect(d.beast?.name).toBe('Agile Scout')
    expect(d.traits.agility?.value).toBe((plain.traits.agility?.value ?? 0) + 1)
    expect(d.evasion?.value).toBe((plain.evasion?.value ?? 0) + 2)
    expect(d.beastAttack).toMatchObject({ trait: 'agility', range: 'Melee', damage: '1d4' })
  })

  test('Evolution raises one more trait while in the form', () => {
    const d = derive(druid({ beastform: 'agile-scout', beastTrait: 'instinct' }))
    expect(d.traits.instinct?.value).toBe(3)
    expect(derive(druid({ beastTrait: 'instinct' })).traits.instinct?.value).toBe(2)
  })

  test('only a class with the feature can be in a form', () => {
    const c = { ...druid({ beastform: 'agile-scout' }), class: 'bard', subclass: null }
    expect(derive(c).beast).toBeNull()
    expect(clampPlay(c).play.beastform).toBeNull()
  })

  test('Legendary and Mythic Beast build on a lower form', () => {
    expect(shapeOf('legendary-beast', null)).toBeNull()
    expect(basesFor('legendary-beast').every((b) => b.tier === 1)).toBe(true)
    const base = shapeOf('agile-scout', null)
    const legend = shapeOf('legendary-beast', 'agile-scout')
    expect(legend?.traitBonus).toBe((base?.traitBonus ?? 0) + 1)
    expect(legend?.evasion).toBe((base?.evasion ?? 0) + 2)
    expect(legend?.attack.dice).toBe('d4+6')
    expect(legend?.features.map((f) => f.name)).toContain('Evolved')
    expect(shapeOf('mythic-beast', 'agile-scout')?.attack.dice).toBe('d6+9')
    expect(stepDie('d12+2', 1)).toBe('d20+2')
  })

  test('transforming costs a Stress, or 3 Hope with Evolution; hybrids cost more', () => {
    expect(transformCost('agile-scout', false)).toEqual({ stress: 1, hope: 0 })
    expect(transformCost('agile-scout', true)).toEqual({ stress: 0, hope: 3 })
    expect(transformCost('legendary-hybrid', false)).toEqual({ stress: 2, hope: 0 })
    expect(transformCost('mythic-hybrid', true)).toEqual({ stress: 2, hope: 3 })
  })
})

describe('companion', () => {
  test('starts at Evasion 10, d6 in Melee, two Experiences at +2', () => {
    const s = companionSheet({ ...newCompanion(), experiences: ['Scout', 'Fetch'] }, 0, 2)
    expect(s).toMatchObject({ evasion: 10, die: 'd6', range: 'Melee', stressSlots: 3, toChoose: 0 })
    expect(s.experiences.map((e) => [e.name, e.value])).toEqual([
      ['Scout', 2],
      ['Fetch', 2],
    ])
  })

  test('training changes the numbers, and only earned training counts', () => {
    const k = {
      ...newCompanion(),
      training: [
        { option: 'aware' as const },
        { option: 'vicious' as const, step: 'damage' as const },
        { option: 'vicious' as const, step: 'range' as const },
        { option: 'intelligent' as const, experience: 1 },
        { option: 'resilient' as const },
        { option: 'light' as const },
      ],
    }
    const all = companionSheet(k, 6, 3)
    expect(all).toMatchObject({
      evasion: 12,
      die: 'd8',
      range: 'Very Close',
      stressSlots: 4,
      hopeSlot: true,
    })
    expect(all.experiences.map((e) => e.value)).toEqual([2, 3, 2])
    expect(companionSheet(k, 1, 2)).toMatchObject({ evasion: 12, die: 'd6', hopeSlot: false })
    expect(companionSheet(k, 8, 2).toChoose).toBe(2)
  })

  test('one-time options are offered once', () => {
    const k = {
      ...newCompanion(),
      training: [{ option: 'light' as const }, { option: 'aware' as const }],
    }
    expect(openTraining(k)).not.toContain('light')
    expect(openTraining(k)).toContain('aware')
  })

  test('a Beastbound Ranger earns a training option per level and a seventh Hope slot', () => {
    const c = newCharacter('t')
    const ranger: Character = {
      ...c,
      class: 'ranger',
      subclass: 'beastbound',
      companion: { ...newCompanion(), training: [{ option: 'light' }] },
      levels: [{ experience: 'x', advancements: [], card: null }],
    }
    const d = derive(ranger)
    expect(d.hasCompanion).toBe(true)
    expect(d.companion?.toChoose).toBe(0)
    expect(d.hopeMax).toBe(7)
    expect(derive({ ...ranger, subclass: 'wayfinder' }).companion).toBeNull()
  })
})
