import { describe, expect, test } from 'bun:test'
import { abilities, contextOf, counterFor, countersAfter } from '../abilities'
import { derive, newCharacter } from '../character'
import { DOMAIN_CARDS, SUBCLASSES } from '../data'

const x = { level: 3, traits: { presence: 2, knowledge: 1 }, spellcast: 'knowledge' as const }

describe('ability cards', () => {
  test('a card with several features is dealt one card per ability, tips folded in', () => {
    const list = abilities([
      { name: 'Unstoppable', text: 'Once per long rest…' },
      { name: 'Tip', text: 'Turn the die.' },
      { name: 'Favor', text: 'You start with 3 Favor.' },
      { name: 'Note', text: 'At most 6.' }
    ])
    expect(list.map(a => a.name)).toEqual(['Unstoppable', 'Favor'])
    expect(list[0]?.asides.map(a => a.text)).toEqual(['Turn the die.'])
    expect(list[1]?.asides.map(a => a.text)).toEqual(['At most 6.'])
  })

  test('named counters', () => {
    expect(counterFor({ name: 'Unstoppable', text: '' }, x)).toMatchObject({ max: 4 })
    expect(counterFor({ name: 'Unstoppable', text: '' }, { ...x, level: 5 })).toMatchObject({
      max: 6
    })
    expect(counterFor({ name: 'Favor', text: '' }, x)).toMatchObject({ max: 6, start: 3 })
    expect(counterFor({ name: 'Prayer Dice', text: '' }, x)).toMatchObject({ max: 1 })
    expect(counterFor({ name: 'Strange Patterns', text: '' }, x)).toMatchObject({
      min: 1,
      max: 12
    })
    expect(counterFor({ name: 'Feed', text: 'place a token' }, x)).toBeNull()
  })

  test('tokens: the most a card holds comes from its text where it can', () => {
    const tokens = (text: string) => counterFor({ name: 'Any', text }, x)?.max
    expect(tokens('Place a number of tokens equal to your Spellcast trait on this card.')).toBe(1)
    expect(tokens('place a number of tokens on this card equal to your Presence.')).toBe(2)
    expect(tokens('You can hold a number of tokens equal to your level.')).toBe(3)
    expect(tokens('Place 8 tokens on this card.')).toBe(8)
    expect(tokens('place tokens equal to the number of Fear in the pool')).toBeNull()
    // Spends another card's tokens: nothing to count here.
    expect(counterFor({ name: 'Twin Fang', text: 'spend an additional token' }, x)).toBeNull()
    expect(counterFor({ name: 'Plain', text: 'Gain a +1 bonus.' }, x)).toBeNull()
  })
})

describe('tokens at a rest and a new session', () => {
  const card = (name: string) => {
    const f =
      DOMAIN_CARDS.find(k => k.name === name) ??
      SUBCLASSES.flatMap(s => [...s.foundation, ...s.specialization, ...s.mastery]).find(
        k => k.name === name
      )
    if (!f) throw new Error(`no feature ${name}`)
    return { owner: `card:${name}`, name, text: f.text }
  }
  const after = (at: 'short' | 'long' | 'session', name: string, held = 2) =>
    countersAfter(at, [card(name)], [], { [`card:${name}`]: held }, x).counters[`card:${name}`]

  test('a card clears or places its tokens when its own words say so', () => {
    expect(after('short', 'Enchanted Talisman')).toBe(0)
    expect(after('long', 'Enchanted Talisman')).toBe(0)
    expect(after('short', 'Thorn Skin')).toBe(0)
    expect(after('short', 'Toxic Concoctions')).toBe(2)
    expect(after('long', 'Toxic Concoctions')).toBe(0)
    // Presence 2: placed again after a long rest, kept through a short one.
    expect(after('long', 'Inspirational Words', 1)).toBe(2)
    expect(after('short', 'Inspirational Words', 1)).toBe(1)
    // Spellcast 1: placed as a session starts.
    expect(after('session', 'Unleash Chaos', 0)).toBe(1)
    expect(after('long', 'Spellcharge')).toBe(2)
  })

  test('each change is a line to read out', () => {
    const c = countersAfter('long', [card('Thorn Skin')], [], { 'card:Thorn Skin': 1 }, x)
    expect(c.lines).toEqual(['Thorn Skin: tokens cleared'])
  })

  test('a card in the vault loses its tokens but is not given new ones', () => {
    const k = card('Inspirational Words')
    expect(countersAfter('long', [], [k], { [k.owner]: 1 }, x).counters[k.owner]).toBe(0)
  })

  test('places what the card says: the trait itself, no minimum unless named', () => {
    const none = { ...x, traits: { presence: 0, knowledge: 0 } }
    const placed = (name: string, y: typeof x & { sage?: number }) => {
      const k = card(name)
      return countersAfter('long', [k], [], {}, y).counters[k.owner] ?? 0
    }
    expect(placed('Inspirational Words', none)).toBe(0)
    expect(placed('Strategic Approach', none)).toBe(1)
    expect(placed('Fane of the Wilds', { ...x, sage: 4 })).toBe(4)
    const gifted = derive({
      ...newCharacter('g'),
      class: 'bard',
      transformation: 'demigod',
      traits: { agility: 0, strength: 0, finesse: 0, instinct: 0, presence: 2, knowledge: 0 }
    })
    expect(gifted.traits.presence?.value).toBe(3)
    expect(contextOf(gifted).traits.presence).toBe(2)
  })
})
