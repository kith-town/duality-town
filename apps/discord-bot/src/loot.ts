/**
 * Loot (SRD 2.0 p.75 items, p.80 consumables): choose a rarity, roll that many
 * d12s, sum them, and read the table at the total.
 */
import { roll } from '@randsum/roller'
import {
  ACCENT,
  type Button,
  type Card,
  die,
  ROLL_ATTRIBUTION,
  sourceLine,
  title,
} from './components'
import {
  discordMarkdown,
  entityOf,
  LOOT_TABLES,
  type LootTable,
  lootEntry,
  RARITY_DICE,
  urlOf,
} from './reference'

export function rollLoot(dice: number): number[] {
  return roll({ sides: 12, quantity: dice }).rolls[0]?.rolls ?? []
}

export function lootCard(
  table: LootTable,
  rolls: number[],
  who: string | null,
  buttons: Button[] = [],
): Card {
  const total = rolls.reduce((a, b) => a + b, 0)
  const tableName = LOOT_TABLES.find((t) => t.value === table)?.name ?? table
  const rarity = RARITY_DICE.find((r) => r.value === rolls.length)?.name.split(' · ')[1]
  const entry = lootEntry(table, total)
  const e = entry && entityOf(entry)
  const meta = [who, `Loot · ${tableName}`, rarity && `${rolls.length}d12 ${rarity}`]
  const dice = `${rolls.map(die).join(' ')} → **${total}**`
  if (!entry || !e || !('text' in e))
    return {
      accent: ACCENT.plum,
      blocks: [
        { kind: 'text', content: title('Nothing on the table', meta) },
        { kind: 'separator' },
        { kind: 'text', content: `${dice}\n${ROLL_ATTRIBUTION}` },
        ...(buttons.length ? [{ kind: 'buttons' as const, buttons }] : []),
      ],
    }
  return {
    accent: ACCENT.gold,
    blocks: [
      { kind: 'text', content: title(e.name, meta) },
      { kind: 'separator' },
      { kind: 'text', content: `${dice}\n\n${discordMarkdown(e.text)}` },
      { kind: 'separator' },
      { kind: 'text', content: `${sourceLine(e.source)}\n${ROLL_ATTRIBUTION}` },
      {
        kind: 'buttons',
        buttons: [...buttons, { label: 'Open on Duality.town', url: urlOf(entry) }],
      },
    ],
  }
}
