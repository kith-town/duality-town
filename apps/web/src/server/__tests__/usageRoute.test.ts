import { describe, expect, test } from 'bun:test'
import { usageRoute } from '../usageRoute'

describe('usageRoute', () => {
  test('the apps count as their section, ids and all', () => {
    expect(usageRoute('/build/c/deadbeef/')).toBe('/build/')
    expect(usageRoute('/campaigns/g/3f9a1c2b/h/hb-4e7d0a91/')).toBe('/campaigns/')
    expect(usageRoute('/join/abcd1234')).toBe('/join/')
    expect(usageRoute('/build/')).toBe('/build/')
  })
  test('reference pages keep their slugs', () => {
    expect(usageRoute('/classes/bard/')).toBe('/classes/bard/')
    expect(usageRoute('/?q=x')).toBe('/')
  })
})
