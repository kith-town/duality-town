import { afterEach, beforeEach, expect, test } from 'bun:test'
import {
  forgetSections,
  hadSection,
  isFolded,
  keepFolded,
  keepSections,
  sawSection
} from '../kithSection'
import type { TableInfo } from '../tables'

const store = new Map<string, string>()
const real = globalThis.localStorage
beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key)
  } as unknown as Storage
})
afterEach(() => {
  globalThis.localStorage = real
})

const table = (id: string, more: Partial<TableInfo> = {}): TableInfo => ({
  id,
  name: id,
  role: 'player',
  gmName: 'Ash',
  ...more
})

test('a listed table on Kith.town has a section, by its campaign too; one that is not is not known', () => {
  expect(hadSection('a')).toBeUndefined()
  keepSections([table('a', { campaignId: 'c', kithCampaignId: 'k' }), table('b')], true)
  expect([hadSection('a'), hadSection('c'), hadSection('b')]).toEqual([true, true, undefined])
  // Linked since: it has one now.
  keepSections([table('b', { kithCampaignId: 'k' })], true)
  expect(hadSection('b')).toBe(true)
})

test('a hidden section stays hidden through the next list, until its own read says otherwise', () => {
  const a = table('a', { campaignId: 'c', kithCampaignId: 'k' })
  sawSection(a, false)
  keepSections([a], true)
  expect([hadSection('a'), hadSection('c')]).toEqual([false, false])
  sawSection(a, true)
  expect(hadSection('c')).toBe(true)
})

test('joining a table keeps what is known of the others; a full list or sign-out drops them', () => {
  sawSection({ id: 'a' }, true)
  keepSections([table('b', { kithCampaignId: 'k' })])
  expect([hadSection('a'), hadSection('b')]).toEqual([true, true])
  keepSections([table('b', { kithCampaignId: 'k' })], true)
  expect(hadSection('a')).toBeUndefined()
  forgetSections()
  expect(hadSection('b')).toBeUndefined()
})

test('a folded section stays folded until it is opened, or sign-out', () => {
  expect(isFolded('a')).toBe(false)
  keepFolded({ id: 'a', campaignId: 'c' }, true)
  keepFolded({ id: 'b' }, true)
  expect([isFolded('a'), isFolded('c'), isFolded('b')]).toEqual([true, true, true])
  keepFolded({ id: 'a', campaignId: 'c' }, false)
  expect([isFolded('a'), isFolded('c'), isFolded('b')]).toEqual([false, false, true])
  forgetSections()
  expect(isFolded('b')).toBe(false)
})
