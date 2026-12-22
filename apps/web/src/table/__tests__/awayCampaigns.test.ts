import { afterEach, beforeEach, expect, it } from 'bun:test'
import { forgetAway, keepAway, keptAway } from '../awayCampaigns'

const store = new Map<string, string>()
const real = globalThis.localStorage
beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key)
  } as Storage
})
afterEach(() => {
  globalThis.localStorage = real
})

it('keeps the hidden campaigns until each leaves the browser, then nothing at all', () => {
  expect(keptAway()).toEqual([])
  keepAway(['a', 'b'])
  forgetAway('a')
  forgetAway('c')
  expect(keptAway()).toEqual(['b'])
  forgetAway('b')
  expect(store.size).toBe(0)
})

it('reads nothing from a value that is not a list', () => {
  store.set('duality.campaigns.away', '{"a":1}')
  expect(keptAway()).toEqual([])
})
