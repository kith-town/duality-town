import { describe, expect, it } from 'bun:test'
import type { Character } from '../character'
import { merge } from '../sync'

const c = (id: string, updatedAt: number) => ({ id, updatedAt, version: 1 }) as Character

describe('merging this device with the account', () => {
  it('takes the newest edit of each character, and sends what the account lacks', () => {
    const plan = merge([c('a', 5), c('b', 1), c('c', 3)], [c('a', 2), c('b', 9), c('d', 4)], [], [])
    expect(plan.list.map((x) => [x.id, x.updatedAt]).sort()).toEqual([
      ['a', 5],
      ['b', 9],
      ['c', 3],
      ['d', 4],
    ])
    expect(plan.send.map((x) => x.id)).toEqual(['a', 'c'])
  })

  it('drops what another device deleted, and sends on what this one deleted signed out', () => {
    const plan = merge([c('a', 5)], [c('b', 1), c('z', 1)], ['a'], ['b', 'never-saved'])
    expect(plan.list.map((x) => x.id)).toEqual(['z'])
    expect(plan.send).toEqual([])
    expect(plan.remove).toEqual(['b'])
  })
})
