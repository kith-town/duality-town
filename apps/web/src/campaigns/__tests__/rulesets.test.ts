import { describe, expect, test } from 'bun:test'
import { bySlug } from 'daggerheart-reference'
import {
  emptyRules,
  has,
  MAX_TRACKERS,
  RULES,
  RULESETS,
  readLink,
  readRules,
  ruleConditions,
  share,
  toggle,
  usesScars,
} from '../rulesets'

describe('the rulesets', () => {
  test('every rule id is unique and named after its ruleset', () => {
    const ids = RULES.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of RULESETS)
      for (const r of s.rules) expect(r.id.startsWith(`${s.id}.`)).toBe(true)
  })

  test('each links to an SRD rules page that exists, on the page it cites', () => {
    for (const s of RULESETS) {
      if (!s.rule) continue
      const page = bySlug('rules', s.rule)
      expect(page?.slug).toBe(s.rule)
      expect(page?.source.page).toBe(s.page)
    }
  })
})

describe('reading rules', () => {
  test('keeps known rules in catalogue order, and drops the rest', () => {
    expect(readRules({ on: ['tech.credits', 'x', 'grimdark.scars'] }).on).toEqual([
      'grimdark.scars',
      'tech.credits',
    ])
    expect(readRules(null)).toEqual(emptyRules())
    expect(readRules([1])).toEqual(emptyRules())
  })

  test('checks a GM rule and caps its trackers', () => {
    const trackers = Array.from({ length: MAX_TRACKERS + 3 }, (_, i) => ({
      id: `t${i}`,
      name: 'Doom',
      kind: 'counter',
      max: 500,
    }))
    const r = readRules({
      homebrew: [
        { id: 'a', name: 'Ruin', text: 'Mark it.', scars: true, trackers },
        { id: 'a', name: 'Duplicate' },
        { name: 'No id' },
        { id: 'b', trackers: [{ id: 'k', kind: 'evil' }] },
      ],
    })
    expect(r.homebrew.map((h) => h.id)).toEqual(['a', 'b'])
    expect(r.homebrew[0]?.trackers).toHaveLength(MAX_TRACKERS)
    expect(r.homebrew[0]?.trackers[0]?.max).toBe(99)
    expect(r.homebrew[1]?.trackers).toEqual([])
  })

  test('a campaign link needs an id', () => {
    expect(readLink({ name: 'x' })).toBeNull()
    expect(readLink({ id: 'g1', name: 'Umbra', rules: { on: ['grimdark.scars'] } })).toEqual({
      id: 'g1',
      table: null,
      name: 'Umbra',
      rules: { on: ['grimdark.scars'], homebrew: [] },
    })
  })
})

describe('adopting rules', () => {
  const grimdark = RULESETS.find((s) => s.id === 'grimdark')
  if (!grimdark) throw new Error('no Grimdark')
  const all = grimdark.rules.map((r) => r.id)

  test('a whole ruleset, or rule by rule', () => {
    let r = toggle(emptyRules(), all, true)
    expect(share(r, grimdark)).toBe('All rules')
    r = toggle(r, ['grimdark.bonfires'], false)
    expect(share(r, grimdark)).toBe(`${all.length - 1} of ${all.length} rules`)
    expect(has(r, 'grimdark.bonfires')).toBe(false)
    expect(share(toggle(r, all, false), grimdark)).toBe('')
  })

  test('Scars come with Grimdark, Wither tokens, or a GM rule that asks', () => {
    expect(usesScars(emptyRules())).toBe(false)
    expect(usesScars(toggle(emptyRules(), ['grimdark.scars'], true))).toBe(true)
    expect(usesScars(toggle(emptyRules(), ['witherwild.tokens'], true))).toBe(true)
    expect(
      usesScars({ on: [], homebrew: [{ id: 'a', name: '', text: '', scars: true, trackers: [] }] }),
    ).toBe(true)
  })

  test('Curses and GM conditions join the conditions', () => {
    const r = {
      ...toggle(emptyRules(), ['fairy-tale.curses'], true),
      homebrew: [
        {
          id: 'a',
          name: 'Dread',
          text: '',
          scars: false,
          trackers: [
            { id: 'k', name: 'Haunted', kind: 'condition' as const, max: 0 },
            { id: 'j', name: 'Doom', kind: 'counter' as const, max: 3 },
          ],
        },
      ],
    }
    expect(ruleConditions(r)).toEqual(['Cursed', 'Haunted'])
  })
})
