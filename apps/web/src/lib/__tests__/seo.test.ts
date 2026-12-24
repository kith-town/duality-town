import { describe, expect, test } from 'bun:test'
import { SECTIONS, sectionOf } from '../collections'
import {
  addressOf,
  entryDescription,
  listDescription,
  listOf,
  ruleDescription,
  structuredData
} from '../seo'
import { all, ref } from '../srd'

const SITE = 'https://duality.town'

describe('descriptions', () => {
  test('no two reference pages share one, and none is longer than a search result shows', () => {
    const said = [
      ...SECTIONS.flatMap(({ collection }) =>
        all(collection).map(entity => entryDescription(collection, entity))
      ),
      ...all('rules').map(ruleDescription),
      ...SECTIONS.map(s => listDescription(s, all(s.collection).length))
    ]
    const seen = new Set<string>()
    expect(said.filter(d => seen.size === seen.add(d).size)).toEqual([])
    expect(said.filter(d => d.length > 155)).toEqual([])
    expect(said.filter(d => d.length < 40)).toEqual([])
  })

  test('gear opens with its numbers', () => {
    const [weapon] = all('weapons')
    if (!weapon) throw new Error('no weapons')
    const said = entryDescription('weapons', weapon)
    expect(said).toStartWith(`${weapon.name}: Tier ${weapon.tier} ${weapon.slot} weapon`)
    expect(said).toContain(`Range ${weapon.range}`)
  })

  test('a rules page is described in sentences, never by a piece of a list', () => {
    const said = all('rules').map(ruleDescription)
    expect(said.filter(d => / - |: *$|: -/.test(d))).toEqual([])
    expect(said.filter(d => !/[.!?…][”"’)]*$/.test(d))).toEqual([])
  })

  test('a list says how many it holds', () => {
    expect(listDescription(sectionOf('classes'), 12)).toStartWith('All 12 classes in the Dagger')
  })
})

describe('where a page is', () => {
  test('both addresses of an entry are one, and any other page is itself', () => {
    expect(addressOf('/classes/bard/')).toBe(addressOf('/2.0/classes/bard/'))
    expect(addressOf('/about/')).toBe('/about/')
  })

  test('only an entry is in a list', () => {
    expect(listOf('/classes/bard/')).toEqual({ title: 'Classes', path: ref('classes') })
    expect(listOf('/2.0/rules/death/')).toEqual({ title: 'Rules', path: ref('rules') })
    expect(listOf('/2.0/classes/')).toBeUndefined()
    expect(listOf('/about/')).toBeUndefined()
  })

  test('its structured data: the site at home, the trail in the reference, else none', () => {
    expect(structuredData('/', 'Home', SITE)).toMatchObject({ '@type': 'WebSite' })
    expect(structuredData('/about/', 'About', SITE)).toBeUndefined()
    expect(structuredData('/classes/bard/', 'Bard', SITE)).toMatchObject({
      itemListElement: [
        { position: 1, name: 'Reference', item: `${SITE}/` },
        { position: 2, name: 'Classes', item: `${SITE}${ref('classes')}` },
        { position: 3, name: 'Bard', item: `${SITE}${addressOf('/classes/bard/')}` }
      ]
    })
  })
})
