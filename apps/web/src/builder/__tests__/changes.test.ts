import { describe, expect, test } from 'bun:test'
import { describeMarks, summarize } from '../changes'
import { newCharacter } from '../character'
import { useKey } from '../rests'

const play = (patch = {}) => ({ ...newCharacter('t').play, ...patch })

describe('the Undo toast line', () => {
  test('slots marked and cleared, with counts', () => {
    expect(describeMarks(play(), { hp: 2 })).toEqual(['Marked 2 Hit Points'])
    expect(describeMarks(play({ stress: 3 }), { stress: 2 })).toEqual(['Cleared a Stress'])
    expect(describeMarks(play(), { armor: 1 })).toEqual(['Marked an Armor Slot'])
    expect(describeMarks(play({ hope: 2 }), { hope: 4 })).toEqual(['Gained 2 Hope'])
    expect(describeMarks(play({ hope: 2 }), { hope: 1 })).toEqual(['Spent a Hope'])
  })

  test('a field set to what it already was says nothing', () => {
    expect(describeMarks(play({ hp: 1 }), { hp: 1 })).toEqual([])
  })

  test('conditions, gold and uses read by name', () => {
    expect(describeMarks(play(), { conditions: ['Hidden'] })).toEqual(['Now Hidden'])
    expect(
      describeMarks(play({ gold: { handfuls: 1, bags: 0, chest: 0 } }), {
        gold: { handfuls: 3, bags: 0, chest: 0 },
      }),
    ).toEqual(['Gold +2 handfuls'])
    const named = (o: string) => (o === 'card:book-of-ava' ? 'Book of Ava' : undefined)
    expect(describeMarks(play(), { used: [useKey('rest', 'card:book-of-ava', 0)] }, named)).toEqual(
      ['Used Book of Ava'],
    )
    expect(describeMarks(play({ used: [useKey('long', 'class:Rally', 0)] }), { used: [] })).toEqual(
      ['Rally ready again'],
    )
    expect(describeMarks(play(), { vault: ['book-of-ava'] }, named)).toEqual([
      'Moved Book of Ava to the vault',
    ])
  })

  test('items added and counted', () => {
    const rope = { name: 'Rope', note: '', qty: 1 }
    expect(describeMarks(play(), { inventory: [rope] })).toEqual(['Added Rope'])
    expect(
      describeMarks(play({ inventory: [rope] }), { inventory: [{ ...rope, qty: 3 }] }),
    ).toEqual(['Rope: 1 → 3'])
  })

  test('a long change is cut to three and a count', () => {
    expect(summarize(['a', 'b'])).toBe('a · b')
    expect(summarize(['a', 'b', 'c', 'd', 'e'])).toBe('a · b · c · 2 more')
    expect(summarize([])).toBe('Sheet updated')
  })
})
