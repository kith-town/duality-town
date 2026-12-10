import { describe, expect, test } from 'bun:test'
import { message, ROLL_ATTRIBUTION } from '../components'
import { diceCard, rollDice } from '../dice'
import { dualityCard, rollDuality } from '../duality'
import { lootCard } from '../loot'

describe('every roll carries the family credit', () => {
  test('the credit line', () => {
    expect(ROLL_ATTRIBUTION).toBe(
      '-# Rolls by [RANDSUM](https://randsum.dev) · [JRVS.works](https://jrvs.works)',
    )
  })

  test('Duality, dice and loot rolls all end with it, below the buttons', () => {
    const dice = rollDice('2d6')
    if ('problem' in dice) throw new Error(dice.problem)
    for (const card of [
      dualityCard(rollDuality({ modifier: 0, advantage: null, difficulty: null }), 'Ana'),
      diceCard(dice, 'Ana'),
      lootCard('items', [1], 'Ana'),
      lootCard('items', [99], 'Ana'),
    ]) {
      const box = message(card).components[0].components
      expect(box.at(-1)).toEqual({ type: 10, content: ROLL_ATTRIBUTION })
    }
  })
})
