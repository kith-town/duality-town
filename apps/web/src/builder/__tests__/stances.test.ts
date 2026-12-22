import { describe, expect, test } from 'bun:test'
import { applySuggestion } from '../../campaigns/suggestions'
import type { Suggestion } from '../../table/protocol'
import { cardDice, oneMoreDie } from '../cardDice'
import { type Character, clampPlay, derive, newCharacter, type Play, setClass } from '../character'
import { boostsFor, focusOf } from '../classPools'
import { applyLevelUp, keptPicks, undoLevel } from '../leveling'
import { restSheet, takeRest } from '../rests'
import { rollDamage, throwExtras } from '../rolls'
import { asMarked } from '../selfCare'
import { settleRoll } from '../settleRoll'
import { levelsSince, oneMoreProficiency, openStances, STANCES, stanceAttack } from '../stances'
import { newCompanion } from '../wilds'

const FOCUS = 'subclass:Foundation:Stance Fighter'
const make = (patch: Partial<Character>, play: Partial<Play> = {}): Character => {
  const c = newCharacter('c1')
  return {
    ...c,
    traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 0, knowledge: -1 },
    ...patch,
    play: { ...c.play, ...play }
  }
}
const martial = (stance: string | null, focus = 2, patch: Partial<Character> = {}) =>
  make(
    {
      class: 'brawler',
      subclass: 'martial-artist',
      primary: 'unarmed',
      stances: ['reliable', stance ?? 'quick'],
      ...patch
    },
    { stance, counters: { [FOCUS]: focus } }
  )

describe('stances', () => {
  test('come from the SRD text, four to a tier', () => {
    expect([1, 2, 3, 4].map(t => STANCES.filter(s => s.tier === t).length)).toEqual([4, 4, 4, 4])
    expect(STANCES.find(s => s.slug === 'anchored')?.text).toContain('+2 bonus')
  })

  test('the first two are from Tier 1, and later ones from the tier or lower', () => {
    const tiers = (known: string[], tier: number) => [
      ...new Set(openStances(known, tier).map(s => s.tier))
    ]
    expect(tiers([], 3)).toEqual([1])
    expect(tiers(['quick'], 3)).toEqual([1])
    expect(tiers(['quick', 'reliable'], 2)).toEqual([1, 2])
    expect(openStances(['quick', 'reliable'], 2).map(s => s.slug)).not.toContain('quick')
  })

  test('change the numbers on the sheet while they are on, for those who know them', () => {
    const off = derive(martial(null))
    const anchored = derive(martial('anchored'))
    expect(anchored.major.value - off.major.value).toBe(2)
    expect(anchored.severe.value - off.severe.value).toBe(2)
    expect(derive(martial('aggressive')).evasion?.value).toBe((off.evasion?.value ?? 0) - 1)
    expect(derive(martial('favored')).primary?.damage).toBe('1d8+1d6+2')
    expect(stanceAttack(derive(martial('reliable')))).toEqual([
      { label: 'Reliable stance', value: 1 }
    ])
    expect(derive(martial('anchored', 2, { stances: ['quick'] })).stance).toBeNull()
    expect(derive(martial('anchored', 2, { subclass: 'juggernaut' })).stance).toBeNull()
  })

  test('Honed costs a Focus and adds a Proficiency to the dice', () => {
    const c = martial('honed')
    const honed = boostsFor(c, derive(c), []).filter(b => b.proficiency)
    expect(honed[0]?.pay(c.play, 1).counters).toEqual({ [FOCUS]: 1 })
    expect(oneMoreProficiency('3d8+3d6+2', 3)).toBe('4d8+4d6+2')
    expect(oneMoreProficiency('d8+2', 1)).toBe('2d8+2')
  })

  test('Aggressive rolls one more die and drops the lowest; Exacting turns a 1 up', () => {
    for (let i = 0; i < 40; i++) {
      const r = rollDamage('2d8+3', false, { extra: 1 })
      expect(r?.rolled).toHaveLength(2)
      expect(r?.dropped?.[0]?.value).toBeLessThanOrEqual(
        Math.min(...(r?.rolled ?? []).map(x => x.value))
      )
      expect(rollDamage('4d4', false, { ones: true })?.rolled.some(x => x.value === 1)).toBe(false)
    }
  })

  test('end at the last Hit Point and at a rest', () => {
    const c = martial('quick')
    const d = derive(c)
    expect(asMarked(c.play, { hp: d.hp?.value }, d.hp?.value ?? 0).stance).toBeNull()
    expect(asMarked(c.play, { hp: 1 }, d.hp?.value ?? 0)).toEqual({ hp: 1 })
    const rest = takeRest(c.play, restSheet(c, d, 'short'), 'short', [], () => 1)
    expect(rest.patch.stance).toBeNull()
    expect(rest.lines).toContain('Dropped out of Quick stance')
  })

  test('end wherever the last Hit Point is marked, and with a level undone', () => {
    const c = martial('quick')
    const full = { ...c, play: { ...c.play, hp: derive(c).hp?.value ?? 0 } }
    expect(clampPlay(full).play.stance).toBeNull()
    expect(clampPlay({ ...c, stances: ['reliable'] }).play.stance).toBeNull()
    expect(clampPlay(c)).toBe(c)
  })

  test('Exacting turns up the 1s of added dice too', () => {
    const dice = [{ name: 'Slayer Dice', count: 60, sides: 4 }]
    expect(throwExtras(dice, { ones: true }).rolled.some(x => x.value === 1)).toBe(false)
  })

  test('hold when a GM suggests marks, which may be several hits', () => {
    const c = martial('quick')
    expect(applySuggestion(c, { marks: { hp: 3 } } as Suggestion).play.stance).toBe('quick')
  })

  test('Honed adds a die to a card that uses the Proficiency', () => {
    const x = { proficiency: 3, level: 8, spellcast: 2 }
    const dice = cardDice('deal **d8+2** magic damage using your Proficiency. Roll **2d6**.', x)
    expect(oneMoreDie(dice, 3).map(y => y.count)).toEqual([4, 2])
  })

  test('Focus Cannon is paid for as it is rolled', () => {
    const c = martial(null)
    const { patch } = settleRoll(
      c,
      derive(c),
      { hope: 3, fear: 5, die: 0, modifier: 0, total: 8, outcome: 'fear' },
      {
        reaction: false,
        experiences: [],
        lent: null,
        team: null,
        boosts: [],
        picked: {},
        fed: false,
        focus: true,
        extra: []
      }
    )
    expect(patch.counters).toEqual({ [FOCUS]: 1 })
    expect(focusOf(c, derive(c))).toMatchObject({ held: 2, max: 6 })
  })
})

describe('what a level gives besides advancements', () => {
  const draft = {
    advancements: [
      { kind: 'hp' as const, tier: 2 },
      { kind: 'stress' as const, tier: 2 }
    ],
    experience: 'Climber'
  }

  test('a stance is learned with the level, and forgotten when it is undone', () => {
    const c = martial(null, 0, { cards: ['bare-bones', 'untouchable'] })
    const up = applyLevelUp(c, {
      ...draft,
      card: 'ferocity',
      stances: ['anchored', 'quick']
    })
    expect(up.levels).toHaveLength(1)
    expect(up.levels[0]).not.toHaveProperty('stances')
    // Room for one more, and Quick is known already.
    expect(up.stances).toEqual(['reliable', 'quick', 'anchored'])
    expect(undoLevel(up).stances).toEqual(['reliable', 'quick'])
    // Room left over does not keep a stance from a tier that is gone.
    expect(undoLevel({ ...up, stances: ['reliable', 'anchored'] }).stances).toEqual(['reliable'])
    const swapped = { ...up, stances: ['reliable', 'anchored', 'quick'] }
    expect(undoLevel(swapped).stances).toEqual(['reliable', 'quick'])
  })

  test('picks go with the advancement that made room for them, and stances with the class', () => {
    const c = martial(null, 0, { subclass: 'juggernaut', stances: [] })
    expect(keptPicks(c, { ...draft, card: null, stances: ['quick'] }).stances).toEqual([])
    const other = setClass(martial('quick'), 'bard')
    expect(other.stances).toEqual([])
    expect(other.play.stance).toBeNull()
  })

  test('a companion is trained with the level, once for each', () => {
    const c = make({
      class: 'ranger',
      subclass: 'beastbound',
      cards: ['gifted-tracker'],
      companion: newCompanion()
    })
    const pick = {
      ...draft,
      training: [{ option: 'aware' as const }, { option: 'light' as const }]
    }
    const up = applyLevelUp(c, { ...pick, card: 'conjure-swarm' })
    expect(up.companion?.training).toEqual([{ option: 'aware' }])
    expect(derive(up).companion).toMatchObject({ evasion: 12, toChoose: 0 })
    expect(undoLevel(up).companion?.training).toEqual([])
    // A one-time option trained on the sheet meanwhile is not taken twice.
    const lit = { ...c, companion: { ...newCompanion(), training: [{ option: 'light' as const }] } }
    const two = { ...draft, card: null, training: [{ option: 'light' as const }] }
    const both = { ...two, training: [...two.training, { option: 'aware' as const }] }
    expect(
      keptPicks({ ...lit, levels: [{ advancements: [], card: null }] }, both).training
    ).toEqual([{ option: 'aware' }])
    expect(keptPicks({ ...lit, levels: [{ advancements: [], card: null }] }, two).training).toEqual(
      []
    )
  })

  test('a card gained by multiclassing counts the levels after it', () => {
    const level = { advancements: [], card: null }
    const multi = { ...level, advancements: [{ kind: 'multiclass' as const, tier: 3 }] }
    expect(levelsSince('Companion', undefined, [level, multi, level, level])).toBe(2)
  })
})
