import { type Character, type Derived, REQUIRED_STEPS, stepsDone } from './character'
import { find } from './data'

/** What a character with no name goes by, on every screen. */
export const UNNAMED = 'Unnamed character'

/** What a character goes by where they have no name yet: "New Bard" while they are being made. */
export function callName(c: Character): string {
  if (c.name.trim()) return c.name.trim()
  if (stepsDone(c) === REQUIRED_STEPS.length) return UNNAMED
  return `New ${find.class(c.class)?.name ?? 'character'}`
}

const said = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean)

/**
 * How a character is described, the same on every screen: "Rogue, Nightwalker". The comma, since
 * many subclasses ("Call of the Brave") cannot stand before a class.
 */
export const classLine = (d: Pick<Derived, 'cls' | 'subclass'>): string =>
  said(d.cls?.name, d.subclass?.name).join(', ')

/** With the level first: "Level 5 Rogue, Nightwalker". */
export const levelLine = (d: Pick<Derived, 'level' | 'cls' | 'subclass'>): string =>
  said(`Level ${d.level}`, classLine(d)).join(' ')

/** Where they come from: "Slyborne Faerie", and "Slyborne Faerie, they/them" with their pronouns. */
export const heritageLine = (
  d: Pick<Derived, 'community' | 'ancestryName' | 'transformation'>,
  pronouns?: string
): string =>
  said(
    said(d.community?.name, d.ancestryName).join(' '),
    d.transformation?.name,
    pronouns?.trim()
  ).join(', ')
