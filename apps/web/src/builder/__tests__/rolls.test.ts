import { describe, expect, test } from 'bun:test'
import { gains, headline, outcomeOf, parseDamage, rollDamage, rollDuality } from '../rolls'

describe('duality dice', () => {
  test('the higher die names the roll and a match is a critical', () => {
    expect(outcomeOf(9, 4)).toBe('hope')
    expect(outcomeOf(4, 9)).toBe('fear')
    expect(outcomeOf(7, 7)).toBe('critical')
  })

  test('a roll adds both dice, the advantage die and the modifier', () => {
    for (let i = 0; i < 200; i++) {
      const r = rollDuality(3, i % 3 === 0 ? 'advantage' : i % 3 === 1 ? 'disadvantage' : null)
      expect(r.hope).toBeGreaterThanOrEqual(1)
      expect(r.hope).toBeLessThanOrEqual(12)
      expect(r.fear).toBeGreaterThanOrEqual(1)
      expect(r.fear).toBeLessThanOrEqual(12)
      if (i % 3 === 0) expect(r.die).toBeGreaterThanOrEqual(1)
      if (i % 3 === 1) expect(r.die).toBeLessThanOrEqual(-1)
      if (i % 3 === 2) expect(r.die).toBe(0)
      expect(Math.abs(r.die)).toBeLessThanOrEqual(6)
      expect(r.total).toBe(r.hope + r.fear + r.die + 3)
      expect(r.outcome).toBe(outcomeOf(r.hope, r.fear))
    }
  })

  test('announced as the SRD has it', () => {
    expect(headline({ total: 13, outcome: 'fear' })).toBe('13 with Fear')
    expect(headline({ total: 17, outcome: 'hope' })).toBe('17 with Hope')
    expect(headline({ total: 20, outcome: 'critical' })).toBe('Critical Success!')
  })

  test('Hope and a critical pay the character; Fear and reaction rolls do not', () => {
    expect(gains('hope', false)).toEqual({ hope: 1, stress: 0 })
    expect(gains('critical', false)).toEqual({ hope: 1, stress: 1 })
    expect(gains('fear', false)).toEqual({ hope: 0, stress: 0 })
    expect(gains('critical', true)).toEqual({ hope: 0, stress: 0 })
  })
})

describe('damage', () => {
  test('reads dice and flat parts', () => {
    expect(parseDamage('2d8+3')).toEqual({ dice: [{ count: 2, sides: 8 }], flat: 3 })
    expect(parseDamage('2d8+2d6')).toEqual({
      dice: [
        { count: 2, sides: 8 },
        { count: 2, sides: 6 }
      ],
      flat: 0
    })
    expect(parseDamage('d10-1')).toEqual({ dice: [{ count: 1, sides: 10 }], flat: -1 })
    expect(parseDamage('3')).toBeNull()
    expect(parseDamage('a lot')).toBeNull()
  })

  test('rolls every die in range and totals it', () => {
    for (let i = 0; i < 100; i++) {
      const d = rollDamage('2d8+1d6+3', false)
      expect(d?.rolled.map(x => x.sides)).toEqual([8, 8, 6])
      for (const x of d?.rolled ?? []) {
        expect(x.value).toBeGreaterThanOrEqual(1)
        expect(x.value).toBeLessThanOrEqual(x.sides)
      }
      expect(d?.total).toBe((d?.rolled.reduce((n, x) => n + x.value, 0) ?? 0) + 3)
    }
  })

  test('a critical adds the most the dice could show (SRD p.50)', () => {
    const d = rollDamage('2d8+1', true)
    expect(d?.critical).toBe(16)
    expect(d?.total).toBe((d?.rolled.reduce((n, x) => n + x.value, 0) ?? 0) + 1 + 16)
  })
})

test('a flat penalty written with a minus sign still rolls', () => {
  expect(parseDamage('2d6−1')).toEqual({ dice: [{ count: 2, sides: 6 }], flat: -1 })
})
