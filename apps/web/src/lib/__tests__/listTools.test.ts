import { describe, expect, test } from 'bun:test'
import { SECTIONS } from '../collections'
import { filterKey, holds, matches, plain, readFilter, writeFilter } from '../listFilter'
import { COMPARABLE, compareTable, facetsFor, tokensFor } from '../listTools'
import { all, bySlug } from '../srd'

const active = (o: Record<string, string[]>) =>
  new Map(Object.entries(o).map(([k, v]) => [k, new Set(v)]))

describe('matches', () => {
  const row = ['tier:2', 'type:bruiser']
  test('no chips pressed shows every row', () => {
    expect(matches(row, active({}))).toBe(true)
    expect(matches(row, active({ tier: [] }))).toBe(true)
  })
  test('chips in one group widen', () => {
    expect(matches(row, active({ type: ['solo', 'bruiser'] }))).toBe(true)
    expect(matches(row, active({ type: ['solo'] }))).toBe(false)
  })
  test('groups narrow', () => {
    expect(matches(row, active({ tier: ['2'], type: ['bruiser'] }))).toBe(true)
    expect(matches(row, active({ tier: ['3'], type: ['bruiser'] }))).toBe(false)
  })
})

describe('facets and tokens', () => {
  test('every chip value is carried by some row, so no chip empties the list', () => {
    for (const c of [
      'adversaries',
      'environments',
      'weapons',
      'armor',
      'beastforms',
      'domain-cards'
    ] as const) {
      const rows = all(c).map(e => tokensFor(c, e).split(' '))
      for (const f of facetsFor(c)) {
        for (const v of f.values) {
          expect(rows.some(r => r.includes(`${f.key}:${v.value}`))).toBe(true)
        }
      }
    }
  })
  test('a domain card is in the deck of each class with its domain', () => {
    const card = all('domain-cards').find(c => c.domain === 'codex')
    if (!card) throw new Error('no Codex card')
    const t = tokensFor('domain-cards', card).split(' ')
    expect(t).toContain('class:bard')
    expect(t).toContain('class:wizard')
    expect(t).not.toContain('class:warrior')
  })
})

describe('compareTable', () => {
  test('every entry has one cell per row', () => {
    for (const c of COMPARABLE) {
      const t = compareTable(c)
      expect(Object.keys(t.items)).toHaveLength(all(c).length)
      for (const it of Object.values(t.items)) expect(it.cells).toHaveLength(t.rows.length)
    }
  })
  test('every reference list can compare', () => {
    expect([...COMPARABLE].sort() as string[]).toEqual(SECTIONS.map(s => s.collection).sort())
  })
  test('cells are plain text', () => {
    const t = compareTable('weapons')
    const w = bySlug('weapons', 'broadsword')
    expect(t.items.broadsword?.cells.at(-1)).toBe(`${w?.feature?.name}: ${w?.feature?.text}`)
    for (const it of Object.values(t.items)) for (const c of it.cells) expect(c).not.toContain('**')
  })
})

describe('the filter in the address', () => {
  const chips = new Map([
    ['tier', new Set(['1', '2'])],
    ['type', new Set(['solo'])]
  ])
  test('reads only the page’s own chips', () => {
    const state = readFilter('?q=bow&tier=2&tier=9&type=nope&view=cards', chips)
    expect(state.q).toBe('bow')
    expect([...state.active]).toEqual([['tier', new Set(['2'])]])
  })
  test('writes the filter back beside what was there, and nothing when it is cleared', () => {
    const state = { q: ' bow ', active: active({ tier: ['1', '2'] }) }
    expect(writeFilter('?view=cards&q=old&tier=1', chips.keys(), state)).toBe(
      '?view=cards&q=bow&tier=1&tier=2'
    )
    expect(
      writeFilter('?q=old&tier=1', chips.keys(), { q: '', active: active({ tier: [] }) })
    ).toBe('')
  })
  test('a list and its links keep one key, with or without the edition', () => {
    expect(filterKey('/2.0/weapons/')).toBe(filterKey('/weapons/'))
  })
})

describe('holds', () => {
  test('any words of the row count, and a name typed apart', () => {
    const text = plain('Potion  Clear 1d4 Hit\nPoints. You can’t')
    expect(holds(text, 'Potion', 'hit points')).toBe(true)
    expect(holds(text, 'Potion', "can't")).toBe(true)
    expect(holds(plain('Longbow'), 'Longbow', 'long bow')).toBe(true)
    expect(holds(text, 'Potion', 'stress')).toBe(false)
  })
})
