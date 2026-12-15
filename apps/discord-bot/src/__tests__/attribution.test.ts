import { describe, expect, test } from 'bun:test'
import { FOOTER_LINE, message } from '../components'
import { diceCard, rollDice } from '../dice'
import { dualityCard, rollDuality } from '../duality'
import { lootCard } from '../loot'

describe('every card ends on the family footer', () => {
  test('the footer line: the site, then Rolls by Randsum', () => {
    expect(FOOTER_LINE).toBe(
      '-# [duality.town](https://duality.town) \\|\\| Rolls by [Randsum](https://randsum.dev)',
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
      expect(box.at(-1)).toEqual({ type: 10, content: FOOTER_LINE })
    }
  })
})
