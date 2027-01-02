import { describe, expect, test } from 'bun:test'
import { message, TEXT_LIMIT } from '../components'
import { lootCard } from '../loot'
import {
  discordMarkdown,
  entries,
  entryCard,
  LOOT_TABLES,
  lootEntry,
  resolve,
  search,
  urlOf
} from '../reference'
import { textOf } from './helpers'

describe('the SRD index', () => {
  test('search puts the exact name first, then prefixes', () => {
    expect(search('bard')[0]).toMatchObject({ collection: 'classes', slug: 'bard' })
    expect(search('acid b')[0]?.name).toBe('Acid Burrower')
    expect(search('')).toEqual([])
  })

  test("search ranks as the site's ⌘K does: a slip is forgiven, a spelled name wins", () => {
    expect(search('acid burower')[0]?.name).toBe('Acid Burrower')
    expect(
      search('wizard')
        .map(e => e.name)
        .slice(0, 2)
    ).toEqual(['Wizard', 'War Wizard'])
  })

  test('a typed name or an autocomplete key resolves to the same entry', () => {
    expect(resolve('classes/bard')).toEqual(resolve('Bard'))
    expect(resolve('nothing like this at all')).toBeUndefined()
    // A slip offered in the list is never taken for a typed answer.
    expect(search('acid burower')[0]?.name).toBe('Acid Burrower')
    expect(resolve('acid burower')).toBeUndefined()
    expect(resolve('help')).toBeUndefined()
    // A whole word over a hit inside one; the plainer name over its variant.
    expect(resolve('walk')?.name).toBe('Wall Walk')
    expect(resolve('wheelchair')?.name).toBe('Combat Wheelchair')
    expect(resolve('Chicken-')?.name).toBe('Chicken-Foot Hut')
    expect(search('wall walk with me?')[0]?.name).toBe('Wall Walk')
  })

  test('links go to the page’s short address', () => {
    expect(urlOf({ collection: 'classes', slug: 'bard' })).toBe(
      'https://duality.town/classes/bard/'
    )
  })
})

describe('entry cards', () => {
  test('every entry renders under Discord limits, with its page and the fine print', () => {
    for (const e of entries()) {
      const card = entryCard(e)
      if (!card) throw new Error(`no card for ${e.collection}/${e.slug}`)
      const msg = message(card)
      const text = textOf(msg)
      expect(text.length).toBeLessThanOrEqual(TEXT_LIMIT + 200)
      expect(text).toContain('Daggerheart™ Compatible. Terms at Daggerheart.com.')
      expect(text).toMatch(/SRD 2\.0 p\.\d+|Playtest[\s\S]*The Void: [\w ]+ p\.\d/)
      expect(msg.allowed_mentions).toEqual({ parse: [] })
    }
  })

  test('tables become lines Discord can show', () => {
    expect(discordMarkdown('| A | B |\n| --- | --- |\n| 1 | 2 |')).toBe('A · B\n1 · 2')
  })
})

describe('loot (SRD p.75, p.80)', () => {
  test('every table has an entry for every total from 1 to 60', () => {
    for (const t of LOOT_TABLES)
      for (let roll = 1; roll <= 60; roll++) expect(lootEntry(t.value, roll)).toBeDefined()
  })

  test('a roll shows the dice, the sum and the entry', () => {
    const text = textOf(message(lootCard('items', [1], 'Ana')))
    expect(text).toContain('Premium Bedroll')
    expect(text).toContain('`1` → **1**')
  })
})
