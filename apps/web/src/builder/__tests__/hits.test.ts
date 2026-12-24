import { describe, expect, test } from 'bun:test'
import { type Character, derive, newCharacter, type Play } from '../character'
import {
  boostsFor,
  conditionsOf,
  endAtRest,
  patternHit,
  raiseUnstoppable,
  unstoppableOf
} from '../classPools'
import { blockedBy, notesFor, optionsFor, sayHit, settleHit } from '../hits'
import { rollDamage } from '../rolls'

const make = (patch: Partial<Character>, play: Partial<Play> = {}): Character => {
  const c = newCharacter('c1')
  return {
    ...c,
    traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 2, knowledge: -1 },
    armor: 'gambeson-armor',
    ...patch,
    play: { ...c.play, ...play }
  }
}
/** The hit's two answers, in words, with the options named. */
const answers = (c: Character, band: number, ...keys: string[]) => {
  const d = derive(c)
  const on = optionsFor(c, d, band).filter(o => keys.includes(o.key))
  expect(on.map(o => o.key).sort()).toEqual([...keys].sort())
  return [false, true].map(slot => sayHit(settleHit(c, d, band, slot, on)))
}
const marks = (c: Character, band: number, slot: boolean, keys: string[] = [], d6 = () => 1) => {
  const d = derive(c)
  const on = optionsFor(c, d, band).filter(o => keys.includes(o.key))
  return settleHit(c, d, band, slot, on, d6)
}
const guardian = (patch: Partial<Character> = {}, play: Partial<Play> = {}) =>
  make({ class: 'guardian', subclass: 'stalwart', ...patch }, play)

describe('a plain hit', () => {
  test('marks its Hit Points, or an Armor Slot and one step fewer', () => {
    const c = make({ class: 'rogue' })
    expect(optionsFor(c, derive(c), 3)).toEqual([])
    expect(answers(c, 3)).toEqual(['Mark 3 Hit Points', 'Use 1 Armor Slot, mark 2 Hit Points'])
    expect(answers(c, 1)).toEqual(['Mark 1 Hit Point', 'Use 1 Armor Slot: no Hit Points'])
    expect(marks(c, 2, true).patch).toEqual({ hp: 1, armor: 1 })
  })
})

describe('what softens it', () => {
  test('Iron Will marks a second Armor Slot, only beside the first', () => {
    expect(answers(guardian(), 3, 'iron-will')).toEqual([
      'Mark 3 Hit Points',
      'Use 2 Armor Slots, mark 1 Hit Point'
    ])
    // A Minor hit needs one slot, so the second is kept.
    expect(answers(guardian(), 1, 'iron-will')[1]).toBe('Use 1 Armor Slot: no Hit Points')
  })

  test('Iron Will is not offered with one slot left', () => {
    const c = guardian()
    const left = derive(c).armorScore.value - 1
    const one = guardian({}, { armor: left })
    expect(optionsFor(one, derive(one), 3).map(o => o.key)).not.toContain('iron-will')
  })

  test('Unstoppable takes a step off while its die is up', () => {
    expect(optionsFor(guardian(), derive(guardian()), 2).map(o => o.key)).toEqual(['iron-will'])
    const c = guardian({}, { counters: { 'class:Unstoppable': 2 } })
    expect(answers(c, 2, 'unstoppable')).toEqual([
      'Mark 1 Hit Point',
      'Use 1 Armor Slot: no Hit Points'
    ])
  })

  test('Get Back Up costs a Stress, for Severe damage alone, and stacks with a slot', () => {
    const c = guardian({ cards: ['get-back-up'] })
    expect(answers(c, 3, 'get-back-up')).toEqual([
      'Mark 2 Hit Points and 1 Stress',
      'Use 1 Armor Slot, mark 1 Hit Point and 1 Stress'
    ])
    expect(optionsFor(c, derive(c), 2).map(o => o.key)).not.toContain('get-back-up')
  })

  test('nothing that costs Stress is offered to someone with none left', () => {
    const c = guardian({ cards: ['get-back-up'] }, { stress: 6 })
    const d = derive(c)
    const card = optionsFor(c, d, 3).find(o => o.key === 'get-back-up')
    expect(card && blockedBy(c, d, card, [])).toBe('Not enough Stress left to mark')
  })

  test('Fortified armor drops two steps a slot', () => {
    const c = make({ class: 'rogue', armor: 'full-fortified-armor' })
    expect(answers(c, 3)[1]).toBe('Use 1 Armor Slot, mark 1 Hit Point')
  })

  test('Thick Skin works once the hit is Minor, and costs nothing until it does', () => {
    const c = make({ class: 'rogue', ancestry: 'dwarf' })
    expect(answers(c, 2, 'thick-skin')).toEqual([
      'Mark 2 Hit Points',
      'Use 1 Armor Slot, mark 2 Stress: no Hit Points'
    ])
  })

  test('Shrug It Off goes to the vault on a 3 or lower', () => {
    const c = guardian({ cards: ['shrug-it-off'] })
    expect(marks(c, 2, false, ['shrug'], () => 3).patch).toEqual({
      hp: 1,
      stress: 1,
      vault: ['shrug-it-off']
    })
    expect(marks(c, 2, false, ['shrug'], () => 4).patch.vault).toBeUndefined()
  })
})

describe('what armor does by itself', () => {
  const wearing = (name: string, play: Partial<Play> = {}) => {
    const c = make({ class: 'rogue' }, play)
    const d = derive(c)
    if (!d.armor) throw new Error('no armor')
    return {
      c,
      d: { ...d, armor: { ...d.armor, slug: 'srd', feature: { name, text: '' } } }
    }
  }
  test('Painful marks a Stress for each slot, or a Hit Point when there is no Stress left', () => {
    const a = wearing('Painful')
    expect(settleHit(a.c, a.d, 2, true, []).patch).toEqual({ hp: 1, armor: 1, stress: 1 })
    const full = wearing('Painful', { stress: 6 })
    expect(settleHit(full.c, full.d, 2, true, []).patch).toEqual({ hp: 2, armor: 1 })
  })
  test('Bulky marks a Stress for damage that stays Severe', () => {
    const a = wearing('Bulky')
    expect(settleHit(a.c, a.d, 3, false, []).patch).toEqual({ hp: 3, stress: 1 })
    expect(settleHit(a.c, a.d, 3, true, []).patch).toEqual({ hp: 2, armor: 1 })
  })
  test('Divine gives a Hope for a slot', () => {
    const a = wearing('Divine', { hope: 2 })
    expect(settleHit(a.c, a.d, 1, true, []).patch).toEqual({ armor: 1, hope: 3 })
  })
  test('Vitreous negates for two slots and lowers the thresholds by hand-set bonuses', () => {
    const a = wearing('Vitreous')
    const [o] = optionsFor(a.c, a.d, 3)
    if (!o) throw new Error('not offered')
    const { patch } = settleHit(a.c, a.d, 3, false, [o])
    expect(patch).toMatchObject({ armor: 2 })
    expect(patch.hp).toBeUndefined()
    expect(patch.bonuses?.map(b => [b.stat, b.value])).toEqual([
      ['major', -5],
      ['severe', -5]
    ])
  })
  test('homebrew that borrows a name keeps its own rules', () => {
    const a = wearing('Fortified')
    const own = { ...a.d, armor: a.d.armor && { ...a.d.armor, slug: 'own:1' } }
    expect(settleHit(a.c, a.d, 3, true, []).hp).toBe(1)
    expect(settleHit(a.c, own, 3, true, []).hp).toBe(2)
  })
})

test('a Seraph’s Prayer Dice are named while any are held', () => {
  const seraph = (prayer: number[]) =>
    make({ class: 'seraph', subclass: 'winged-sentinel' }, { prayer })
  const names = (c: Character) => notesFor(c, derive(c)).before.map(n => n.name)
  expect(names(seraph([3]))).toEqual(['Prayer Dice'])
  expect(names(seraph([]))).toEqual([])
})

describe('dice a class adds to damage', () => {
  test('Sneak Attack and Marked for Death: as many dice as the tier, for free', () => {
    const rogue = make({ class: 'rogue' })
    const [sneak] = boostsFor(rogue, derive(rogue), [])
    expect(sneak).toMatchObject({ name: 'Sneak Attack', sides: 6, most: 1, free: true })
    expect(sneak?.pay(rogue.play, 1)).toEqual({})
    const assassin = make({ class: 'assassin' })
    expect(boostsFor(assassin, derive(assassin), [])[0]).toMatchObject({ sides: 4, most: 1 })
  })

  test('the Unstoppable Die goes up with a hit and ends past its highest', () => {
    const at = (n: number) => {
      const c = guardian({}, { counters: { 'class:Unstoppable': n } })
      const die = unstoppableOf(c, derive(c))
      return { held: die?.held, next: die && raiseUnstoppable(c.play, die).counters }
    }
    expect(at(2)).toEqual({ held: 2, next: { 'class:Unstoppable': 3 } })
    expect(at(4)).toEqual({ held: 4, next: { 'class:Unstoppable': 0 } })
  })

  test('Strange Patterns watches both Duality Dice', () => {
    const c = make({ class: 'wizard' }, { counters: { 'class:Strange Patterns': 7 } })
    const d = derive(c)
    expect(patternHit(c, d, { hope: 7, fear: 2 })).toBe(7)
    expect(patternHit(c, d, { hope: 2, fear: 7 })).toBe(7)
    expect(patternHit(c, d, { hope: 2, fear: 3 })).toBeNull()
  })

  test('a Powerful weapon in the Aggressive stance drops two dice', () => {
    for (let i = 0; i < 50; i++) {
      const r = rollDamage('2d8+3', true, { extra: 2 })
      expect(r?.rolled).toHaveLength(2)
      expect(r?.dropped).toHaveLength(2)
      expect(r?.critical).toBe(16)
      const kept = Math.min(...(r?.rolled ?? []).map(x => x.value))
      for (const x of r?.dropped ?? []) expect(x.value).toBeLessThanOrEqual(kept)
    }
  })
})

describe('what an option costs', () => {
  test('Brace costs nothing when it marks no second slot', () => {
    const c = make({ class: 'guardian', cards: ['brace'] })
    expect(optionsFor(c, derive(c), 2).map(o => o.key)).toContain('brace')
    expect(answers(c, 2, 'brace')[0]).toBe('Mark 2 Hit Points')
    expect(answers(c, 1, 'brace')[1]).toBe('Use 1 Armor Slot: no Hit Points')
    expect(answers(c, 3, 'brace')[1]).toBe('Use 2 Armor Slots, mark 1 Hit Point and 1 Stress')
  })

  test('Splendor-touched counts the Stress the others cost', () => {
    const splendor = ['splendortouched', 'bolt-beacon', 'mending-touch', 'reassurance']
    const c = make({
      class: 'guardian',
      cards: ['get-back-up', ...splendor],
      levels: Array.from({ length: 7 }, () => ({ advancements: [], card: null }))
    })
    const d = derive(c)
    const room = (left: number): Character => ({
      ...c,
      play: { ...c.play, stress: d.stress.value - left }
    })
    const on = ['get-back-up', 'splendor-stress']
    // Severe: Get Back Up's Stress and two in place of the HP.
    expect(answers(room(3), 3, ...on)[0]).toBe('Mark 3 Stress: no Hit Points')
    expect(answers(room(2), 3, ...on)[0]).toBe('Mark 2 Hit Points and 1 Stress')
  })

  test('Gracetouched pays the Stress there is no room for with Armor Slots', () => {
    const grace = ['gracetouched', 'notorious', 'never-upstaged', 'endless-charisma']
    const c = make({
      class: 'guardian',
      cards: ['get-back-up', ...grace],
      levels: Array.from({ length: 7 }, () => ({ advancements: [], card: null }))
    })
    const d = derive(c)
    const slots = d.armorScore.value
    const at = (stress: number, armor: number): Character => ({
      ...c,
      play: { ...c.play, stress: d.stress.value - stress, armor: slots - armor }
    })
    const block = (x: Character, cards = d) => {
      const o = optionsFor(x, cards, 3).find(y => y.key === 'get-back-up')
      return o && blockedBy(x, cards, o, [])
    }
    // Stress goes first.
    expect(answers(at(1, 2), 3, 'get-back-up')[0]).toBe('Mark 2 Hit Points and 1 Stress')
    // None left: a slot pays, beside the one that softens the hit.
    expect(block(at(0, 2))).toBeNull()
    expect(answers(at(0, 2), 3, 'get-back-up')).toEqual([
      'Use 1 Armor Slot, mark 2 Hit Points',
      'Use 2 Armor Slots, mark 1 Hit Point'
    ])
    expect(marks(at(0, 2), 3, false, ['get-back-up']).patch).toEqual({
      hp: 2,
      armor: slots - 1
    })
    // The last slot pays for the card, so it can't soften the hit as well.
    expect(marks(at(0, 1), 3, true, ['get-back-up']).patch).toEqual({ hp: 2, armor: slots })
    expect(block(at(0, 0))).toBe('Not enough Stress left to mark')
    // Lined negates only Minor damage: picked on a Major hit, it keeps no slot from softening it.
    const lined = { ...at(0, 1), armor: 'advanced-brigandine-armor' }
    const worn = derive(lined)
    lined.play = { ...lined.play, armor: worn.armorScore.value - 1 }
    expect(answers(lined, 2, 'lined')).toEqual([
      'Mark 2 Hit Points',
      'Use 1 Armor Slot, mark 1 Hit Point'
    ])
    lined.play = { ...lined.play, armor: worn.armorScore.value - 2 }
    expect(answers(lined, 2, 'lined')[1]).toBe('Use 2 Armor Slots: no Hit Points')
    // Below 4 Grace cards it does nothing.
    const three = { ...d, loadout: d.loadout.filter(k => k.slug !== 'notorious') }
    expect(block(at(0, 2), three)).toBe('Not enough Stress left to mark')
  })

  test('a slot Unyielding Armor spares never brings in one the button did not name', () => {
    const c = guardian({ cards: ['unyielding-armor', 'brace'], armor: 'full-fortified-armor' })
    expect(derive(c).armor?.feature?.name).toBe('Fortified')
    expect(answers(c, 2, 'brace')[1]).toBe('Use 1 Armor Slot: no Hit Points')
    expect(marks(c, 2, true, ['brace'], () => 6).patch).toEqual({ hp: 1 })
  })

  test('Valor-touched clears an Armor Slot when HP is marked and none is', () => {
    const valor = ['valortouched', 'forceful-push', 'bare-bones', 'bold-presence']
    const c = make({ class: 'guardian', cards: valor }, { armor: 1 })
    expect(derive(c).loadout.map(k => k.domain)).toEqual(['valor', 'valor', 'valor', 'valor'])
    expect(marks(c, 1, false).patch).toEqual({ hp: 1, armor: 0 })
    expect(marks(c, 2, true).patch).toEqual({ hp: 1, armor: 2 })
  })

  test('a hit already brought to nothing marks no slot', () => {
    const c = guardian({}, { counters: { 'class:Unstoppable': 2 } })
    expect(answers(c, 1, 'unstoppable')).toEqual(['No Hit Points to mark', 'No Hit Points to mark'])
  })
})

test('Unstoppable keeps Vulnerable off, everywhere it is read, until a rest ends it', () => {
  const c = guardian({}, { counters: { 'class:Unstoppable': 2 }, conditions: ['Restrained'] })
  const d = derive(c)
  const full = { ...c, play: { ...c.play, stress: d.stress.value } }
  expect(conditionsOf(full, d)).toEqual([])
  const rested = endAtRest(full, d)
  expect(rested.lines).toEqual(['Unstoppable ended'])
  const after = { ...full, play: { ...full.play, ...rested.patch } }
  expect(conditionsOf(after, d)).toEqual(['Restrained', 'Vulnerable'])
})
