/** What a weapon's or armor's feature says in numbers. No imports, so the Worker can read it too. */

export const GEAR_MOD =
  /([+−-])(\d+) (?:to )?(?:your )?(all character traits and Evasion|Evasion|Armor Score|damage thresholds|Severe damage threshold|attack rolls|Agility|Strength|Finesse|Instinct|Presence|Knowledge)\b/g

type Written = { name: string; feature: { name: string; text: string } | null }

/**
 * Homebrew as anyone but the table reads it: the numbers, without the names and rules a player wrote.
 * Showing those to the public would be Sharing Adaptive Content outside the Permitted Formats
 * (DPCGL §1.8, §1.9, §2.1(b)), as with a campaign's homebrew (`campaigns/homebrew.ts`).
 */
export function numbersOnly<T extends Written>(gear: T, name: string): T {
  const bonuses = [...(gear.feature?.text ?? '').matchAll(GEAR_MOD)].map(m => m[0])
  return {
    ...gear,
    name,
    feature: bonuses.length ? { name: 'Homebrew', text: bonuses.join('; ') } : null
  }
}
