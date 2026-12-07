import { describe, expect, test } from 'bun:test'
import { all, brokenErrata, EDITION, errata, errataFor } from '../index'

describe('errata ledger', () => {
  test('parses, and every entry names a real errata source and entity', () => {
    expect(() => errata()).not.toThrow()
    expect(brokenErrata()).toEqual([])
  })

  test('each entity is listed at most once per errata', () => {
    const keys = errata().entries.map((e) => `${e.errata} ${e.collection}/${e.slug}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test('the edition names every errata the ledger cites', () => {
    const urls = new Set(EDITION.errata.map((e) => e.url))
    for (const s of errata().sources) expect(urls.has(s.url)).toBe(true)
  })

  test('the data carries what the ledger says the SRD carries', () => {
    const spear = all('weapons').find((w) => w.slug === 'spear')
    expect(spear?.damage.dice).toBe('d8+3')
    expect(spear?.feature ?? undefined).toBeUndefined()
    const anguish = all('domain-cards').find((c) => c.slug === 'savor-the-anguish')
    expect(anguish?.type).toBe('ability')
    // The one correction SRD 2.0 does not carry: the data follows the SRD.
    expect(errataFor('weapons', 'buckler')[0]?.entry.status).toBe('not-in-srd')
    expect(all('weapons').find((w) => w.slug === 'buckler')?.feature?.text).toContain('Armor Score')
  })

  test('errataFor returns the entries for one entity with their source', () => {
    const [first] = errataFor('transformations', 'werewolf')
    expect(first?.source.date).toBe('2026-08-25')
    expect(errataFor('classes', 'bard')).toEqual([])
  })
})
