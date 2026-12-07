import { describe, expect, test } from 'bun:test'
import {
  breakdown,
  consequence,
  type DualityResult,
  headline,
  outcomeOf,
  rollDuality,
  totalOf,
} from '../duality'

const r = (x: Partial<DualityResult>): DualityResult => ({
  hope: 5,
  fear: 7,
  die: 0,
  modifier: 1,
  advantage: null,
  difficulty: null,
  ...x,
})

describe('duality dice (SRD p.47-49)', () => {
  test('the SRD example: Hope 5, Fear 7, +1 is "13 with Fear"', () => {
    expect(totalOf(r({}))).toBe(13)
    expect(headline(r({}))).toBe('13 with Fear')
    expect(consequence(r({}))).toBe('The GM gains a Fear.')
  })

  test('matching dice are a Critical Success, whatever the Difficulty', () => {
    const crit = r({ hope: 3, fear: 3, difficulty: 30 })
    expect(outcomeOf(crit)).toBe('critical')
    expect(headline(crit)).toBe('7 · Critical Success!')
    expect(consequence(crit)).toContain('clear a Stress')
  })

  test('with a Difficulty it names success or failure', () => {
    expect(headline(r({ hope: 9, fear: 2, difficulty: 12 }))).toBe('Success with Hope')
    expect(headline(r({ hope: 3, fear: 2, difficulty: 12 }))).toBe('Failure with Hope')
    expect(headline(r({ hope: 2, fear: 9, difficulty: 12 }))).toBe('Success with Fear')
    expect(consequence(r({ hope: 2, fear: 3, difficulty: 12 }))).toContain('major consequence')
  })

  test('the advantage die counts toward the total and is shown signed', () => {
    const d = r({ advantage: 'disadvantage', die: -4 })
    expect(totalOf(d)).toBe(9)
    expect(breakdown(d)).toContain('Disadvantage −4')
  })

  test('a real roll stays in range and keeps the request', () => {
    for (let i = 0; i < 200; i++) {
      const x = rollDuality({ modifier: 2, advantage: 'advantage', difficulty: 10 })
      expect(x.hope).toBeGreaterThanOrEqual(1)
      expect(x.hope).toBeLessThanOrEqual(12)
      expect(x.fear).toBeLessThanOrEqual(12)
      expect(x.die).toBeGreaterThanOrEqual(1)
      expect(x.die).toBeLessThanOrEqual(6)
      expect(x.difficulty).toBe(10)
    }
    const dis = rollDuality({ modifier: 0, advantage: 'disadvantage', difficulty: null })
    expect(dis.die).toBeLessThan(0)
  })
})
