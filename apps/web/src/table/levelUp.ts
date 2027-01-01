/**
 * The GM levels up the party (SRD p.53: everyone at the same time). The room holds the level each
 * character is to reach, one above what it was; its player takes it on their own sheet, when they
 * like (`builder/LevelReady.tsx`), and the GM sees who has (`campaigns/LevelParty.tsx`).
 */

/** The last level there is, as the Builder has it (`MAX_LEVEL`), which a room doesn't load. */
export const TOP_LEVEL = 10

/** The level to reach, by character. */
export type LevelUp = Record<string, number>

/** A character as its player's browser sends it, as far as its level. */
export function levelIn(character: unknown): { id: string; level: number } | null {
  const c = character as { id?: unknown; levels?: unknown } | null
  if (typeof c?.id !== 'string') return null
  return { id: c.id, level: 1 + (Array.isArray(c.levels) ? c.levels.length : 0) }
}

/** The level this character still has to reach, or null. */
export function levelOwed(up: LevelUp | undefined, character: unknown): number | null {
  const at = levelIn(character)
  const to = at ? up?.[at.id] : undefined
  return at && to !== undefined && at.level < to ? to : null
}

/** One level for each of these characters that has one left, or null where none does. */
export function raised(characters: readonly unknown[]): LevelUp | null {
  const up: LevelUp = {}
  for (const c of characters) {
    const at = levelIn(c)
    if (at && at.level < TOP_LEVEL) up[at.id] = at.level + 1
  }
  return Object.keys(up).length > 0 ? up : null
}
