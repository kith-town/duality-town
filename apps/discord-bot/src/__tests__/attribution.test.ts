import { describe, expect, test } from 'bun:test'
import { message, ROLL_ATTRIBUTION } from '../components'
import { diceCard, rollDice } from '../dice'
import { dualityCard, rollDuality } from '../duality'
import { lootCard } from '../loot'
import { textOf } from './helpers'

describe('every roll credits RANDSUM', () => {
  test('the credit line', () => {
    expect(ROLL_ATTRIBUTION).toBe('-# Rolled with 🎲 with [RANDSUM](https://randsum.dev)')
  })

  test('Duality roll, dice roll and loot roll all carry it', () => {
    const dice = rollDice('2d6')
    if (!dice) throw new Error('2d6 did not roll')
    for (const card of [
      dualityCard(rollDuality({ modifier: 0, advantage: null, difficulty: null }), 'Ana'),
      diceCard(dice, 'Ana'),
      lootCard('items', [1], 'Ana'),
      lootCard('items', [99], 'Ana'),
    ])
      expect(textOf(message(card))).toContain(ROLL_ATTRIBUTION)
  })
})
