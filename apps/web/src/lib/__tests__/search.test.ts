import { describe, expect, test } from 'bun:test'
import { prepareSearchRows, rankSearchRows, type SearchRow } from '../search'

const ROWS: SearchRow[] = [
  ['Bard', 'Classes', '/classes/bard/'],
  ['Bare Bones', 'Abilities', '/abilities/bare-bones/'],
  ['Rally', 'Abilities', '/abilities/rally/'],
  ['Wizard', 'Classes', '/classes/wizard/'],
  ['Hope', 'Rules', '/rules/hope/'],
  ['Armor', 'Rules', '/rules/armor/'],
  ['Charm Relic', 'Items', '/items/charm-relic/'],
  ['The Basics', 'Rules', '/rules/the-basics/'],
  ['Basilisk', 'Adversaries', '/adversaries/basilisk/'],
  ['Rune Ward', 'Abilities', '/abilities/rune-ward/'],
  ['Bolt', 'Items', '/items/bolt/'],
  ['Mana Bolt', 'Abilities', '/abilities/mana-bolt/'],
]

const ENTRIES = prepareSearchRows(ROWS)
const names = (query: string) => rankSearchRows(ENTRIES, query).map((row) => row[0])

describe('rankSearchRows', () => {
  test('a blank query finds nothing', () => {
    expect(names('  ')).toEqual([])
  })
  test('the exact name leads its prefixes', () => {
    expect(names('bar')).toEqual(['Bard', 'Bare Bones'])
    // A slip is no hit when a name was spelled right.
    expect(names('bard')).toEqual(['Bard'])
  })
  test('a plural and a slip still find the name', () => {
    expect(names('bards')[0]).toBe('Bard')
    expect(names('wizrad')).toEqual(['Wizard'])
  })
  test('a slip finds the name it meant over a hit inside another word', () => {
    expect(names('armr')[0]).toBe('Armor')
    expect(names('barebones')).toEqual(['Bare Bones'])
    // A later word of a name spelled right hides slips too.
    expect(names('ward')).toEqual(['Rune Ward'])
  })
  test('a name holding the filler as typed leads', () => {
    expect(names('the bas')[0]).toBe('The Basics')
    expect(names('bas')[0]).toBe('Basilisk')
    // Typed words count at word starts only, never over the exact name.
    expect(names('a bolt')[0]).toBe('Bolt')
  })
  test('filler words drop away', () => {
    expect(names('what is hope?')[0]).toBe('Hope')
  })
  test('the limit cuts the list', () => {
    expect(rankSearchRows(ENTRIES, 'ba', 1).map((row) => row[0])).toEqual(['Bard'])
  })
})
