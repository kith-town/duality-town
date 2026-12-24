import { type Character, REQUIRED_STEPS, stepsDone } from './character'
import { find } from './data'

/** What a character goes by where they have no name yet: "New Bard" while they are being made. */
export function callName(c: Character): string {
  if (c.name.trim()) return c.name.trim()
  if (stepsDone(c) === REQUIRED_STEPS.length) return 'Unnamed'
  return `New ${find.class(c.class)?.name ?? 'character'}`
}
