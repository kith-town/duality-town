import { describe, expect, it } from 'bun:test'
import { levelOf, MAX_LEVEL, newCharacter } from '../../builder/character'
import { levelIn, levelOwed, raised, TOP_LEVEL } from '../levelUp'

const at = (id: string, level: number) => ({ id, levels: Array(level - 1).fill({}) })

describe('leveling up the party', () => {
  it('reads a level as the Builder does', () => {
    expect(TOP_LEVEL).toBe(MAX_LEVEL)
    const c = newCharacter('a')
    expect(levelIn(c)).toEqual({ id: c.id, level: levelOf(c) })
  })

  it('gives each character one level, and none past the last', () => {
    expect(raised([at('a', 1), at('b', 9), at('c', 10), null])).toEqual({ a: 2, b: 10 })
    expect(raised([at('c', 10)])).toBeNull()
  })

  it('is owed until the level is reached', () => {
    expect(levelOwed({ a: 2 }, at('a', 1))).toBe(2)
    expect(levelOwed({ a: 2 }, at('a', 2))).toBeNull()
    expect(levelOwed({ a: 2 }, at('b', 1))).toBeNull()
    expect(levelOwed(undefined, at('a', 1))).toBeNull()
  })
})
