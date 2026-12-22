import { describe, expect, test } from 'bun:test'
import { all, COLLECTIONS, type CollectionName } from '../index'
import { brokenLinks } from '../links'

describe('daggerheart-reference', () => {
  for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
    test(`${name} parses against its schema`, () => {
      expect(() => all(name)).not.toThrow()
    })
  }

  test('every cross-reference resolves', () => {
    expect(brokenLinks()).toEqual([])
  })

  test('the SRD counts', () => {
    expect(all('classes')).toHaveLength(13)
    expect(all('subclasses')).toHaveLength(26)
    expect(all('domains')).toHaveLength(10)
    expect(all('domain-cards')).toHaveLength(210)
    for (const d of all('domains'))
      expect(all('domain-cards').filter(c => c.domain === d.slug)).toHaveLength(21)
  })

  // SRD 2.0 p.1 names the Witherwild frame Public Game Content: it is one rules section.
  test('holds the Witherwild campaign frame (pp. 184-189) as one rules section', () => {
    const frame = all('rules').filter(r => r.source.page >= 184 && r.source.page <= 189)
    expect(frame.map(r => r.slug)).toEqual(['the-witherwild'])
    expect(frame[0]?.body).toContain('### Corruption from the Witherwild')
  })
  // SRD 2.0 p.73: ten Tier 2 armors were once read as text of the Armor rule.
  test('no armor is left in a rule as a line of numbers', () => {
    const rows = all('rules').filter(r => /^\*\*[^*]+\*\* \d+ \/ \d+ \d+$/m.test(r.body))
    expect(rows.map(r => r.slug)).toEqual([])
    expect(all('armor').filter(a => a.source.page === 73 && a.tier === 2)).toHaveLength(10)
  })

  test('no rule has a heading twice in a row with nothing between', () => {
    const empty = all('rules').filter(r => /^(### .+)\n+\1$/m.test(r.body))
    expect(empty.map(r => r.slug)).toEqual([])
  })
})
