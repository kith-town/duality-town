/**
 * Loot (SRD 2.0 p.75 items, p.80 consumables): choose a rarity, roll that many
 * d12s, sum them, and read the table at the total.
 */
import { roll } from '@randsum/roller'
import { ACCENT, type Button, type Card, FINE_PRINT, ROLL_ATTRIBUTION } from './components'
import {
  discordMarkdown,
  entityOf,
  LOOT_TABLES,
  type LootTable,
  lootEntry,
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
  const entry = lootEntry(table, total)
  const e = entry && entityOf(entry)
  const kicker = `-# LOOT · ${tableName.toUpperCase()}${who ? ` · ${who.toUpperCase()}` : ''}`
  const dice = `${rolls.length}d12 [${rolls.join(', ')}] = **${total}**\n${ROLL_ATTRIBUTION}`
  if (!entry || !e || !('text' in e))
    return {
      accent: ACCENT.plum,
      blocks: [
        { kind: 'text', content: kicker },
        { kind: 'text', content: `## ${total} · Nothing on the table\n${dice}` },
        ...(buttons.length ? [{ kind: 'buttons' as const, buttons }] : []),
      ],
    }
  return {
    accent: ACCENT.gold,
    blocks: [
      { kind: 'text', content: kicker },
      { kind: 'text', content: `## ${e.name}\n${dice}` },
      { kind: 'text', content: discordMarkdown(e.text) },
      { kind: 'text', content: `-# ${e.source.book} p.${e.source.page} · ${FINE_PRINT}` },
      {
        kind: 'buttons',
        buttons: [...buttons, { label: 'Open on Duality.town', url: urlOf(entry) }],
      },
    ],
  }
}
