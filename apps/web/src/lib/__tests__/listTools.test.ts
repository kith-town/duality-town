import { describe, expect, test } from 'bun:test'
import {
  filterKey,
  holds,
  matches,
  phrasesOf,
  plain,
  readFilter,
  readQuery,
  singular,
  writeFilter
} from '../listFilter'
import { excerptOf, facetsFor, tokensFor } from '../listTools'
import { all } from '../srd'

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
  const phrases = phrasesOf(facetsFor('weapons'), ['weapons', 'weapon'])
  const said = (text: string, name: string, query: string, tokens: string[] = []) =>
    holds(plain(text), name, tokens, readQuery(query, phrases))
  test('any words of the row count, and a name typed apart', () => {
    const text = 'Potion  Clear 1d4 Hit\nPoints. You can’t'
    expect(said(text, 'Potion', 'hit points')).toBe(true)
    expect(said(text, 'Potion', "can't")).toBe(true)
    expect(said('Longbow', 'Longbow', 'long bow')).toBe(true)
    expect(said(text, 'Potion', 'stress')).toBe(false)
  })
  test('hyphens are spaces, and words may stand apart', () => {
    expect(said('Greatsword Two-Handed', 'Greatsword', 'two handed')).toBe(true)
    expect(said('Greatsword Massive', 'Greatsword', 'massive, great')).toBe(true)
    expect(said('Greatsword Massive', 'Greatsword', 'mass bow')).toBe(false)
  })
  test('what a chip is called is that chip', () => {
    const longsword = all('weapons').find(w => w.slug === 'longsword')
    if (!longsword) throw new Error('no Longsword')
    const tokens = tokensFor('weapons', longsword).split(' ')
    expect(said('Longsword', 'Longsword', 'tier 1 primary weapons', tokens)).toBe(true)
    expect(said('Longsword', 'Longsword', 'physical damage', tokens)).toBe(true)
    expect(said('Longsword', 'Longsword', 'tier 2 longsword', tokens)).toBe(false)
    expect(said('Longsword', 'Longsword', 'secondary', tokens)).toBe(false)
    // The longest name wins: "very close" is not "close".
    expect([...(readQuery('very close bows', phrases).active.get('range') ?? [])]).toEqual([
      'very-close'
    ])
  })
  test('a list’s own name, one or many, asks for nothing', () => {
    expect(['adversaries', 'classes', 'weapons', 'armor'].map(singular)).toEqual([
      'adversary',
      'class',
      'weapon',
      'armor'
    ])
  })
  test('a feature is found by its name, and only on what has it', () => {
    for (const collection of ['weapons', 'armor'] as const) {
      const names = new Set(all(collection).flatMap(e => (e.feature ? [e.feature.name] : [])))
      const tokens = new Map(
        all(collection).map(e => [e.slug, tokensFor(collection, e).split(' ')])
      )
      const slugs = [...tokens.values()].flat().filter(t => t.startsWith('feature:'))
      const known = phrasesOf(facetsFor(collection), [], new Set(slugs.map(t => t.slice(8))))
      for (const name of names) {
        const query = readQuery(`${name} feature`, known)
        const found = all(collection).filter(e =>
          holds(
            plain(`${e.name} ${e.feature?.name} ${e.feature?.text}`),
            e.name,
            tokens.get(e.slug) ?? [],
            query
          )
        )
        expect(found.map(e => e.slug)).toEqual(
          all(collection)
            .filter(e => e.feature?.name === name)
            .map(e => e.slug)
        )
      }
    }
  })
  test('a number is a whole word', () => {
    expect(said('Deal 10 damage', 'Bomb', 'bomb 10')).toBe(false)
    expect(said('Bomb Deal 10 damage', 'Bomb', 'bomb 10')).toBe(true)
    expect(said('Bomb Deal 10 damage', 'Bomb', 'bomb 1')).toBe(false)
  })
})

describe('excerptOf', () => {
  test('a list reads as one line', () => {
    expect(excerptOf('Choose one:\n- Gain a Hope.\n- Clear a **Stress**.')).toBe(
      'Choose one: Gain a Hope; Clear a Stress.'
    )
    expect(excerptOf('Gain two:\n- One slot\n- +2 Evasion\n\nThen rest.')).toBe(
      'Gain two: One slot; +2 Evasion. Then rest.'
    )
  })
  test('it ends at a sentence, else at a word', () => {
    expect(excerptOf('One is short. Two is longer than that.', 20)).toBe('One is short.')
    expect(excerptOf('One sentence, with no end in sight', 20)).toBe('One sentence, with…')
  })
  test('no card’s is longer than its measure', () => {
    for (const card of all('domain-cards')) {
      const text = excerptOf(card.text)
      expect(text.length).toBeLessThanOrEqual(221)
    }
  })
})
