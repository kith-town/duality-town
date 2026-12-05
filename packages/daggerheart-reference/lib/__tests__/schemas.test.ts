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
      expect(all('domain-cards').filter((c) => c.domain === d.slug)).toHaveLength(21)
  })

  test('leaves out the Witherwild campaign frame (pp. 184-189)', () => {
    for (const r of all('rules')) expect(r.source.page < 184 || r.source.page > 189).toBe(true)
  })
})
