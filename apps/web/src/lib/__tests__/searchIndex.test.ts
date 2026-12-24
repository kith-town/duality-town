import { describe, expect, test } from 'bun:test'
import { GET } from '../../pages/search.json'
import { anchor, sections } from '../md'
import { prepareSearchRows, rankSearchRows, type SearchRow } from '../search'
import { all, bySlug, ref } from '../srd'

const rows = (await (GET as unknown as () => Response)().json()) as SearchRow[]
const entries = prepareSearchRows(rows)
const urls = (query: string) => rankSearchRows(entries, query).map(row => row[2])

describe('the ⌘K index', () => {
  test('every rule it opens has the heading it names', () => {
    const places = new Set(
      all('rules').flatMap(r => [
        ref('rules'),
        ref('rules', r.slug),
        ...sections(r.body).map(({ id }) => `${ref('rules', r.slug)}#${id}`)
      ])
    )
    const lost = rows.filter(([, , url]) => url.startsWith(ref('rules')) && !places.has(url))
    expect(lost).toEqual([])
  })
  test.each([
    ['hp', 'rules/combat/#hit-points-damage-thresholds'],
    ['hit points', 'rules/combat/#hit-points-damage-thresholds'],
    ['short rest', 'rules/downtime/'],
    ['long rest', 'rules/downtime/'],
    ['death move', 'rules/death/'],
    ['critical success', 'rules/making-moves-taking-action/#overview'],
    ['crit', 'rules/making-moves-taking-action/#overview'],
    ['roll with fear', 'rules/making-moves-taking-action/#overview'],
    ['help an ally', 'rules/making-moves-taking-action/#hope'],
    ['melee', 'rules/maps-range-and-movement/'],
    ['proficiency', 'rules/attacking/#damage-rolls'],
    ['initiative', 'rules/turn-order-action-economy/'],
    ['harrowbone', 'armor/harrowbone-armor/'],
    // A list before the rules on what is in it.
    ['weapons', 'weapons/'],
    ['armor', 'armor/'],
    ['rules', 'rules/'],
    // A feature by its own name, where it stands or in the list of what has it.
    ['make a scene', 'classes/bard/#make-a-scene'],
    ['reloading', 'weapons/?q=Reloading%20feature'],
    // The site's own pages, by everyday words.
    ['pdf', 'downloads/'],
    ['errata', 'changelog/'],
    ['x card', 'how-to-use/the-x-card/'],
    ['character sheet', 'build/']
  ])('%s finds its place first', (query, place) => {
    expect(urls(query)[0]).toBe(`/${place}`)
  })
  test('every feature it opens is on its page', () => {
    const lost = rows.filter(([name, , url]) => {
      const [, collection, slug, id] = /^\/([a-z-]+)\/([a-z-]+)\/#(.+)$/.exec(url) ?? []
      if (!id || collection === 'rules') return false
      const names = JSON.stringify(bySlug(collection as 'classes', slug ?? ''))
      return anchor(name) !== id || !names.includes(JSON.stringify(name))
    })
    expect(lost).toEqual([])
  })
  test('a place is listed once, whichever of its names was typed', () => {
    const found = urls('hit points')
    expect(new Set(found).size).toBe(found.length)
  })
})
