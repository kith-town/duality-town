/**
 * The SRD collections the campaign tools read: adversaries and environments,
 * imported as JSON (the `reference` gate has already parsed them).
 */
import type { Entity } from 'daggerheart-reference'
import adversariesJson from 'daggerheart-reference/data/adversaries.json'
import environmentsJson from 'daggerheart-reference/data/environments.json'
import type { AdversaryType } from './encounter'

export type Adversary = Entity<'adversaries'> & { type: AdversaryType }
export type Environment = Entity<'environments'>

export const ADVERSARIES = adversariesJson as unknown as Adversary[]
export const ENVIRONMENTS = environmentsJson as unknown as Environment[]

const ADV = new Map(ADVERSARIES.map((a) => [a.slug, a]))
const ENV = new Map(ENVIRONMENTS.map((e) => [e.slug, e]))

export const findAdversary = (slug: string) => ADV.get(slug)
export const findEnvironment = (slug: string | null) => (slug ? ENV.get(slug) : undefined)

export const TYPES: AdversaryType[] = [
  'Bruiser',
  'Horde',
  'Leader',
  'Minion',
  'Ranged',
  'Skulk',
  'Social',
  'Solo',
  'Standard',
  'Support',
]

/** One-line summaries of each type, from the SRD's list (p.93). */
export const TYPE_NOTES: Record<AdversaryType, string> = {
  Bruiser: 'Tough; deliver powerful attacks.',
  Horde: 'Groups of identical creatures acting together as a single unit.',
  Leader: 'Command and summon other adversaries.',
  Minion: 'Easily dispatched but dangerous in numbers.',
  Ranged: 'Fragile in close encounters but deal high damage at range.',
  Skulk: 'Maneuver and exploit opportunities to ambush opponents.',
  Social: 'Present challenges around conversation instead of combat.',
  Solo: 'Present a formidable challenge to a whole party, with or without support.',
  Standard: 'Representative of their fictional group.',
  Support: 'Enhance their allies and disrupt their opponents.',
}

/** A colour per type, so a roster reads at a glance. Our own, from the site tokens. */
export const TYPE_COLOR: Record<AdversaryType, string> = {
  Bruiser: 'var(--domain-blade)',
  Horde: 'var(--domain-valor)',
  Leader: 'var(--domain-splendor)',
  Minion: 'var(--domain-bone)',
  Ranged: 'var(--domain-codex)',
  Skulk: 'var(--domain-midnight)',
  Social: 'var(--domain-grace)',
  Solo: 'var(--band)',
  Standard: 'var(--teal)',
  Support: 'var(--domain-sage)',
}
