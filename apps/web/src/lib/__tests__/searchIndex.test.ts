import { describe, expect, test } from 'bun:test'
import { GET } from '../../pages/search.json'
import { anchor } from '../md'
import { prepareSearchRows, rankSearchRows, type SearchRow } from '../search'
import { all, ref } from '../srd'

const rows = (await (GET as unknown as () => Response)().json()) as SearchRow[]
const entries = prepareSearchRows(rows)
const urls = (query: string) => rankSearchRows(entries, query).map(row => row[2])

describe('the ⌘K index', () => {
  test('every rule it opens has the heading it names', () => {
    const places = new Set(
      all('rules').flatMap(r => [
        ref('rules', r.slug),
        ...[...r.body.matchAll(/^### (.+)$/gm)].map(
          m => `${ref('rules', r.slug)}#${anchor(m[1] ?? '')}`
        )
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
    ['harrowbone', 'armor/harrowbone-armor/']
  ])('%s finds its place first', (query, place) => {
    expect(urls(query)[0]).toBe(`/2.0/${place}`)
  })
  test('a place is listed once, whichever of its names was typed', () => {
    const found = urls('hit points')
    expect(new Set(found).size).toBe(found.length)
  })
})
