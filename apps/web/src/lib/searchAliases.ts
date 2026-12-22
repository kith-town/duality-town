import type { SearchRow } from './search'

/**
 * What people type for a rule the SRD names otherwise, or only names inside a section:
 * "hp", "short rest", "crit". Each opens the section that explains it. A name, the rule's
 * slug, and the heading in it (none: the top of the page).
 */
const ALIASES: readonly (readonly [name: string, rule: string, heading?: string])[] = [
  ['HP (Hit Points)', 'combat', 'Hit Points & Damage Thresholds'],
  ['Major and Severe damage', 'combat', 'Hit Points & Damage Thresholds'],
  ['Short rest', 'downtime'],
  ['Long rest', 'downtime'],
  ['Resting and healing', 'downtime'],
  ['Death move', 'death'],
  ['Dying', 'death'],
  ['Unconscious', 'death'],
  ['Scar', 'death'],
  ['Crit', 'making-moves-taking-action', 'Overview'],
  ['Critical success', 'making-moves-taking-action', 'Overview'],
  ['Roll with Hope', 'making-moves-taking-action', 'Overview'],
  ['Roll with Fear', 'making-moves-taking-action', 'Overview'],
  ['Help an Ally', 'making-moves-taking-action', 'Hope'],
  ['Tag Team Roll', 'making-moves-taking-action', 'Tag Team Rolls'],
  ['Disadvantage', 'making-moves-taking-action', 'Advantage & Disadvantage'],
  ['Melee', 'maps-range-and-movement'],
  ['Very Close', 'maps-range-and-movement'],
  ['Close', 'maps-range-and-movement'],
  ['Far', 'maps-range-and-movement'],
  ['Very Far', 'maps-range-and-movement'],
  ['Proficiency', 'attacking', 'Damage Rolls'],
  ['Armor Slots', 'armor', 'Reducing Incoming Damage'],
  ['Hide', 'conditions', 'Hidden'],
  ['Money', 'gold'],
  ['Initiative', 'turn-order-action-economy']
]

/** The words as search rows; `hrefOf` and `ruleName` come from the page, which has the rules. */
export function aliasRows(
  ruleName: (slug: string) => string,
  hrefOf: (slug: string, heading?: string) => string
): SearchRow[] {
  return ALIASES.map(([name, rule, heading]) => [
    name,
    `Rules · ${ruleName(rule)}`,
    hrefOf(rule, heading)
  ])
}
