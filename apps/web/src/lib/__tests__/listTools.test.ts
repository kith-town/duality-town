import { describe, expect, test } from 'bun:test'
import { SECTIONS } from '../collections'
import { matches } from '../listFilter'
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
      'domain-cards',
    ] as const) {
      const rows = all(c).map((e) => tokensFor(c, e).split(' '))
      for (const f of facetsFor(c)) {
        for (const v of f.values) {
          expect(rows.some((r) => r.includes(`${f.key}:${v.value}`))).toBe(true)
        }
      }
    }
  })
  test('a domain card is in the deck of each class with its domain', () => {
    const card = all('domain-cards').find((c) => c.domain === 'codex')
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
    expect([...COMPARABLE].sort() as string[]).toEqual(SECTIONS.map((s) => s.collection).sort())
  })
  test('cells are plain text', () => {
    const t = compareTable('weapons')
    const w = bySlug('weapons', 'broadsword')
    expect(t.items.broadsword?.cells.at(-1)).toBe(`${w?.feature?.name}: ${w?.feature?.text}`)
    for (const it of Object.values(t.items)) for (const c of it.cells) expect(c).not.toContain('**')
  })
})
