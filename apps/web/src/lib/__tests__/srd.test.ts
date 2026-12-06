import { describe, expect, test } from 'bun:test'
import { COLLECTIONS, type CollectionName } from 'daggerheart-reference'
import { collectionFile } from 'daggerheart-reference/api'
import { all, canonicalOf, EDITION_SEGMENTS, LATEST, ref } from '../srd'

describe('reference pages follow the API', () => {
  test('pages read the API collection files', () => {
    for (const c of Object.keys(COLLECTIONS) as CollectionName[])
      expect(all(c)).toEqual(collectionFile(c).items)
  })

  test('every page is versioned like the API, plus the unversioned latest alias', () => {
    expect(LATEST).toBe('2.0')
    expect(EDITION_SEGMENTS).toEqual([undefined, '2.0'])
    expect(ref('classes', 'bard')).toBe('/2.0/classes/bard/')
    expect(ref('rules')).toBe('/2.0/rules/')
  })

  test('aliases name the versioned page as canonical', () => {
    expect(canonicalOf('/classes/bard/')).toBe('/2.0/classes/bard/')
    expect(canonicalOf('/2.0/classes/bard/')).toBe('/2.0/classes/bard/')
    expect(canonicalOf('/rules/death/')).toBe('/2.0/rules/death/')
    expect(canonicalOf('/build/')).toBeUndefined()
    expect(canonicalOf('/')).toBeUndefined()
  })
})
