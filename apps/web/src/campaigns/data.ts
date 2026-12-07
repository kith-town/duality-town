/**
 * The SRD collections the campaign tools read: adversaries and environments,
 * imported as JSON (the `reference` gate has already parsed them).
 */
import type { Entity } from 'daggerheart-reference'
import adversariesJson from 'daggerheart-reference/data/adversaries.json'
import environmentsJson from 'daggerheart-reference/data/environments.json'
import type { AdversaryType } from './encounter'
import type { Homebrew, HomebrewAdversary, HomebrewEnvironment } from './homebrew'

export type SrdAdversary = Entity<'adversaries'> & { type: AdversaryType; homebrew?: undefined }
export type SrdEnvironment = Entity<'environments'> & { homebrew?: undefined }
/** An SRD adversary, or one of the campaign's homebrew (`homebrew: true`, no `source`). */
export type Adversary = SrdAdversary | HomebrewAdversary
export type Environment = SrdEnvironment | HomebrewEnvironment

export const ADVERSARIES = adversariesJson as unknown as SrdAdversary[]
export const ENVIRONMENTS = environmentsJson as unknown as SrdEnvironment[]

const ADV = new Map(ADVERSARIES.map((a) => [a.slug, a]))
const ENV = new Map(ENVIRONMENTS.map((e) => [e.slug, e]))

/** Look up a slug in the SRD, then in the campaign's homebrew, if given. */
export const findAdversary = (slug: string, hb?: Homebrew): Adversary | undefined =>
  ADV.get(slug) ?? hb?.adversaries.find((a) => a.slug === slug)
export const findEnvironment = (slug: string | null, hb?: Homebrew): Environment | undefined =>
  slug ? (ENV.get(slug) ?? hb?.environments.find((e) => e.slug === slug)) : undefined

/** Where an entry's page is: the SRD reference page, or none for homebrew. */
export const pageOf = (collection: 'adversaries' | 'environments', x: Adversary | Environment) =>
  x.homebrew ? undefined : `/${collection}/${x.slug}/`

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
