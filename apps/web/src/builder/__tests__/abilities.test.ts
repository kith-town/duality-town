import { describe, expect, test } from 'bun:test'
import { abilities, counterFor } from '../abilities'

const x = { level: 3, traits: { presence: 2, knowledge: 1 }, spellcast: 'knowledge' as const }

describe('ability cards', () => {
  test('a card with several features is dealt one card per ability, tips folded in', () => {
    const list = abilities([
      { name: 'Unstoppable', text: 'Once per long rest…' },
      { name: 'Tip', text: 'Turn the die.' },
      { name: 'Favor', text: 'You start with 3 Favor.' },
      { name: 'Note', text: 'At most 6.' },
    ])
    expect(list.map((a) => a.name)).toEqual(['Unstoppable', 'Favor'])
    expect(list[0]?.asides.map((a) => a.text)).toEqual(['Turn the die.'])
    expect(list[1]?.asides.map((a) => a.text)).toEqual(['At most 6.'])
  })

  test('named counters', () => {
    expect(counterFor({ name: 'Unstoppable', text: '' }, x)).toMatchObject({ max: 4 })
    expect(counterFor({ name: 'Unstoppable', text: '' }, { ...x, level: 5 })).toMatchObject({
      max: 6,
    })
    expect(counterFor({ name: 'Favor', text: '' }, x)).toMatchObject({ max: 6, start: 3 })
    expect(counterFor({ name: 'Prayer Dice', text: '' }, x)).toMatchObject({ max: 1 })
    expect(counterFor({ name: 'Strange Patterns', text: '' }, x)).toMatchObject({
      min: 1,
      max: 12,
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
