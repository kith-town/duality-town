import { describe, expect, test } from 'bun:test'
import { COLLECTIONS, type CollectionName } from 'daggerheart-reference'
import { collectionFile } from 'daggerheart-reference/api'
import { isPlaytest } from 'daggerheart-reference/playtest'
import {
  all,
  canonicalOf,
  EDITION_SEGMENTS,
  LATEST,
  LATEST_ALIASES,
  ref,
  withPlaytest
} from '../srd'

describe('reference pages follow the API', () => {
  test('pages read the API collection files', () => {
    for (const c of Object.keys(COLLECTIONS) as CollectionName[])
      expect(all(c)).toEqual(collectionFile(c).items)
  })

  test('every page is at a short address, and at its edition’s', () => {
    expect(LATEST).toBe('2.0')
    expect(EDITION_SEGMENTS).toEqual([undefined, '2.0'])
    expect(ref('classes', 'bard')).toBe('/classes/bard/')
    expect(ref('rules')).toBe('/rules/')
  })

  test('the latest edition’s address names the short one as canonical', () => {
    expect(canonicalOf('/classes/bard/')).toBe('/classes/bard/')
    expect(canonicalOf('/2.0/classes/bard/')).toBe('/classes/bard/')
    expect(canonicalOf('/rules/death/')).toBe('/rules/death/')
    expect(canonicalOf('/build/')).toBeUndefined()
    expect(canonicalOf('/')).toBeUndefined()
  })

  test('the sitemap leaves out the latest edition’s addresses', () => {
    expect(LATEST_ALIASES).toBe('/2.0/*')
  })
})

test('The Void’s playtest entries join the latest pages, and never an edition’s', () => {
  const slugs = (edition?: string) => withPlaytest('classes', edition).map(c => c.slug)
  expect(slugs()).toContain('summoner')
  expect(slugs('2.0')).not.toContain('summoner')
  expect(all('classes').some(isPlaytest)).toBe(false)
})
