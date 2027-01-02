import { describe, expect, test } from 'bun:test'
import { CREDIT, FOOTER_LINE, message } from '../components'
import { diceCard, rollDice } from '../dice'
import { dualityCard, rollDuality } from '../duality'
import { lootCard } from '../loot'
import { entryCard } from '../reference'

describe('a card ends on the family footer', () => {
  test('the footer line: the site, then Rolls by RANDSUM', () => {
    expect(FOOTER_LINE).toBe(
      '-# [duality.town](https://duality.town) \\|\\| Rolls by [RANDSUM](https://randsum.dev)'
    )
  })

  test('a card with no site button ends with it', () => {
    const dice = rollDice('2d6')
    if ('problem' in dice) throw new Error(dice.problem)
    for (const card of [
      dualityCard(rollDuality({ modifier: 0, advantage: null, difficulty: null }), 'Ana'),
      diceCard(dice, 'Ana'),
      lootCard('items', [99], 'Ana')
    ]) {
      const box = message(card).components[0].components
      expect(box.at(-1)).toEqual({ type: 10, content: FOOTER_LINE })
    }
  })

  test('a card with an Open on Duality.town button ends on the dice credit alone', () => {
    for (const card of [
      entryCard({ collection: 'classes', slug: 'bard', name: 'Bard' }),
      lootCard('items', [1], 'Ana')
    ]) {
      if (!card) throw new Error('no card')
      expect(card.blocks.at(-2)).toMatchObject({
        kind: 'buttons',
        buttons: [{ label: 'Open on Duality.town' }]
      })
      expect(card.blocks.at(-1)).toEqual(CREDIT)
    }
    expect(CREDIT).toEqual({ kind: 'text', content: '-# Rolls by [RANDSUM](https://randsum.dev)' })
  })
})
