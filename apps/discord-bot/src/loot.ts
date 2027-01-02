/**
 * Loot (SRD 2.0 p.75 items, p.80 consumables): choose a rarity, roll that many
 * d12s, sum them, and read the table at the total.
 */
import { rollTable } from '@randsum/games/tables'
import {
  ACCENT,
  type Button,
  type Card,
  CREDIT,
  die,
  FOOTER,
  sourceLine,
  title
} from './components'
import {
  discordMarkdown,
  entityOf,
  LOOT_TABLES,
  type LootTable,
  lootEntry,
  lootRows,
  RARITY_DICE,
  urlOf
} from './reference'

/** Each d12 as it fell, rolled on the table by `@randsum/games/tables`; `lootCard` reads the total. */
export function rollLoot(table: LootTable, dice: number): number[] {
  return [...rollTable(lootRows(table), { dice: `${dice}d12` }).dice]
}

export function lootCard(
  table: LootTable,
  rolls: number[],
  who: string | null,
  buttons: Button[] = []
): Card {
  const total = rolls.reduce((a, b) => a + b, 0)
  const tableName = LOOT_TABLES.find(t => t.value === table)?.name ?? table
  const rarity = RARITY_DICE.find(r => r.value === rolls.length)?.name.split(' · ')[1]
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
        { kind: 'text', content: dice },
        ...(buttons.length ? [{ kind: 'buttons' as const, buttons }] : []),
        FOOTER
      ]
    }
  return {
    accent: ACCENT.gold,
    blocks: [
      { kind: 'text', content: title(e.name, meta) },
      { kind: 'separator' },
      { kind: 'text', content: `${dice}\n\n${discordMarkdown(e.text)}` },
      { kind: 'separator' },
      { kind: 'text', content: sourceLine(e.source) },
      {
        kind: 'buttons',
        buttons: [...buttons, { label: 'Open on Duality.town', url: urlOf(entry) }]
      },
      CREDIT
    ]
  }
}
