/**
 * Homebrew: adversaries and environments a GM writes for one campaign.
 *
 * They live inside the campaign, so they are as private as it is: in this
 * browser, and in the owner's account once signed in. Nothing here is ever
 * published or listed for anyone else. That is deliberate: the DPCGL lets a
 * group use its own adaptations privately (§1.8, private use is not Sharing),
 * but a public gallery of them would be Sharing Adaptive Content outside the
 * Permitted Formats (§1.9, §2.1(b)).
 *
 * A homebrew entry has the SRD shape minus `source`, plus `homebrew: true`, so
 * the cards, the Battle Point maths and the run view treat it as any other.
 * Its slug starts `hb-`, which no SRD slug does.
 */
import type { Entity } from 'daggerheart-reference'
import type { AdversaryType } from './encounter'

export type HomebrewAdversary = Omit<Entity<'adversaries'>, 'source'> & {
  type: AdversaryType
  homebrew: true
}
export type HomebrewEnvironment = Omit<Entity<'environments'>, 'source'> & { homebrew: true }

export type Homebrew = {
  adversaries: HomebrewAdversary[]
  environments: HomebrewEnvironment[]
}

export type HomebrewKind = 'adversary' | 'environment'

export const HB_PREFIX = 'hb-'
export const isHomebrew = (slug: string | null | undefined) => !!slug?.startsWith(HB_PREFIX)
export const hbSlug = () => `${HB_PREFIX}${crypto.randomUUID().slice(0, 8)}`

export const emptyHomebrew = (): Homebrew => ({ adversaries: [], environments: [] })

type Numbers = Pick<HomebrewAdversary, 'difficulty' | 'thresholds' | 'hp' | 'stress'> & {
  modifier: string
  damage: string
}
/**
 * A tier's usual numbers: the SRD's Adversary Stat Block Benchmarks,
 * with the Hit Points and Stress its Standard adversaries most often have.
 */
const TYPICAL: Record<number, Numbers> = {
  1: {
    modifier: '+1',
    damage: '1d8+2',
    difficulty: 11,
    thresholds: { major: 7, severe: 12 },
    hp: 4,
    stress: 3
  },
  2: {
    modifier: '+2',
    damage: '2d8+4',
    difficulty: 14,
    thresholds: { major: 10, severe: 20 },
    hp: 4,
    stress: 3
  },
  3: {
    modifier: '+3',
    damage: '3d8+5',
    difficulty: 17,
    thresholds: { major: 20, severe: 32 },
    hp: 7,
    stress: 5
  },
  4: {
    modifier: '+4',
    damage: '4d10+12',
    difficulty: 20,
    thresholds: { major: 25, severe: 45 },
    hp: 6,
    stress: 4
  }
}
const typical = (tier: number): Numbers => TYPICAL[tier] ?? (TYPICAL[1] as Numbers)

/** Another tier's numbers, while the GM has not changed any of this tier's. */
export function toTier(a: HomebrewAdversary, tier: number): HomebrewAdversary {
  const { modifier, damage, ...was } = typical(a.tier)
  const untouched =
    a.attack.modifier === modifier &&
    a.attack.damage === damage &&
    a.difficulty === was.difficulty &&
    a.thresholds.major === was.thresholds.major &&
    a.thresholds.severe === was.thresholds.severe &&
    a.hp === was.hp &&
    a.stress === was.stress
  if (!untouched) return { ...a, tier }
  const { modifier: m, damage: d, ...next } = typical(tier)
  return { ...a, tier, ...next, attack: { ...a.attack, modifier: m, damage: d } }
}

export function newAdversary(tier = 1): HomebrewAdversary {
  const { modifier, damage, difficulty, thresholds, hp, stress } = typical(tier)
  return {
    homebrew: true,
    slug: hbSlug(),
    name: '',
    tier,
    type: 'Standard',
    description: '',
    motives: '',
    difficulty,
    thresholds,
    hp,
    stress,
    attack: {
      modifier,
      name: 'Strike',
      range: 'Melee',
      damage,
      damageType: 'physical'
    },
    experiences: [],
    features: []
  }
}

export function newEnvironment(tier = 1): HomebrewEnvironment {
  return {
    homebrew: true,
    slug: hbSlug(),
    name: '',
    tier,
    type: 'Exploration',
    description: '',
    impulses: '',
    difficulty: 10 + 3 * tier,
    potentialAdversaries: '',
    features: []
  }
}

/** A homebrew copy of an SRD stat block, to change into something of your own. */
export function adaptAdversary(a: Entity<'adversaries'>): HomebrewAdversary {
  const { source: _source, ...rest } = a
  return {
    ...structuredClone(rest),
    type: a.type as AdversaryType,
    homebrew: true,
    slug: hbSlug(),
    name: `${a.name} (homebrew)`
  }
}

export function adaptEnvironment(e: Entity<'environments'>): HomebrewEnvironment {
  const { source: _source, ...rest } = e
  return { ...structuredClone(rest), homebrew: true, slug: hbSlug(), name: `${e.name} (homebrew)` }
}

/** Encounters in the campaign that use a homebrew entry, for the delete warning. */
export function usedIn(
  slug: string,
  encounters: { name: string; roster: { slug: string }[]; environment: string | null }[]
): string[] {
  return encounters
    .filter(e => e.environment === slug || e.roster.some(l => l.slug === slug))
    .map(e => e.name || 'Untitled encounter')
}

/** Drop a deleted entry from every encounter that used it. */
export function withoutEntry<
  E extends {
    roster: { slug: string }[]
    environment: string | null
    table: { slug: string }[]
  }
>(encounters: E[], slug: string): E[] {
  return encounters.map(e => ({
    ...e,
    roster: e.roster.filter(l => l.slug !== slug),
    table: e.table.filter(t => t.slug !== slug),
    environment: e.environment === slug ? null : e.environment
  }))
}

/** Keep only well-formed entries from a saved campaign (an older or hand-edited body). */
export function cleanHomebrew(raw: unknown): Homebrew {
  const h = (raw ?? {}) as Partial<Homebrew>
  const ok = (x: unknown): x is { slug: string } =>
    !!x && typeof x === 'object' && isHomebrew((x as { slug?: unknown }).slug as string)
  return {
    adversaries: Array.isArray(h.adversaries)
      ? h.adversaries.filter(ok).map(a => ({ ...a, homebrew: true }))
      : [],
    environments: Array.isArray(h.environments)
      ? h.environments.filter(ok).map(e => ({ ...e, homebrew: true }))
      : []
  }
}
