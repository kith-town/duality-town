/**
 * The Martial Artist's stances (SRD 2.0 p.13): which there are, which a
 * character knows, and what the active one does to the sheet and its rolls.
 * Focus, which pays for them, is a pool like the others in `classPools.ts`.
 */
import {
  type Character,
  type Derived,
  type LevelUp,
  type Play,
  TRAITS,
  type Trait
} from './character'
import { find, type Subclass } from './data'
import type { DamageStyle } from './rolls'
import type { Bonus } from './stats'
import type { Shape } from './wilds'

export type Stance = { slug: string; name: string; tier: number; text: string }

/** Every stance, read from the class's own Martial Stances section. */
export const STANCES: Stance[] = (() => {
  const body = find.class('brawler')?.sections?.find(s => s.title === 'Martial Stances')?.body ?? ''
  let tier = 1
  return body.split('\n').flatMap(line => {
    const heading = line.match(/^### Tier (\d)/)
    if (heading) tier = Number(heading[1])
    const m = line.match(/^\*\*\*(.+?):\*\*\* (.+)$/)
    return m
      ? [{ slug: (m[1] as string).toLowerCase(), name: m[1] as string, tier, text: m[2] as string }]
      : []
  })
})()

export const stanceOf = (slug: string | null | undefined) => STANCES.find(s => s.slug === slug)

/** Known from the start; each level gained adds one. */
export const FIRST_STANCES = 2

/** Stances still open to learn: the first two come from Tier 1, the rest from the tier or lower. */
export function openStances(known: string[], tier: number): Stance[] {
  const first = known.filter(s => stanceOf(s)?.tier === 1).length
  return STANCES.filter(
    s =>
      !known.includes(s.slug) &&
      s.tier <= tier &&
      (s.tier === 1 || first >= Math.min(FIRST_STANCES, known.length + 1))
  )
}

const BONUS: Record<string, Bonus> = {
  aggressive: { evasion: -1 },
  anchored: { major: 2, severe: 2 }
}

export type ActiveStance = Stance & {
  bonus?: Bonus
  /** Favored: the highest trait, added to damage rolls. */
  damage: number
}

/** The stance a character is in: one they know, while they hold Stance Fighter. */
export function activeStance(
  c: Pick<Character, 'stances' | 'play'>,
  slots: number,
  trait: (t: Trait) => number,
  beast: Shape | null
): ActiveStance | null {
  const stance = stanceOf(c.play.stance)
  if (!stance || !(c.stances ?? []).slice(0, slots).includes(stance.slug)) return null
  const bonus = BONUS[stance.slug]
  // A Beastform's traits are the character's while it lasts.
  const now = (t: Trait) =>
    trait(t) +
    (beast?.trait === t ? beast.traitBonus : 0) +
    (beast && c.play.beastTrait === t ? 1 : 0)
  return {
    ...stance,
    ...(bonus ? { bonus } : {}),
    damage: stance.slug === 'favored' ? Math.max(0, ...TRAITS.map(now)) : 0
  }
}

/** A stance ends at the last Hit Point, however it was marked, and when it is no longer known. */
export const stanceLost = (play: Play, d: Pick<Derived, 'stance' | 'hp'>): Partial<Play> =>
  play.stance && (!d.stance || play.hp >= (d.hp?.value ?? 0)) ? { stance: null } : {}

/** Levels gained since a foundation card came: from level 1, or from the level that multiclassed. */
export function levelsSince(card: string, own: Subclass | undefined, levels: LevelUp[]): number {
  if (own?.foundation.some(f => f.name === card)) return levels.length
  const at = levels.findIndex(l => l.advancements.some(a => a.kind === 'multiclass'))
  return at < 0 ? 0 : levels.length - 1 - at
}

type InStance = { stance: ActiveStance | null }

/** Reliable's +1, as a part of an attack roll. */
export const stanceAttack = ({ stance }: InStance): { label: string; value: number }[] =>
  stance?.slug === 'reliable' ? [{ label: 'Reliable stance', value: 1 }] : []

/** What the stance does to an attack's damage dice: Aggressive's extra die, Exacting's 1s. */
export const stanceStyle = ({ stance }: InStance): DamageStyle => ({
  extra: stance?.slug === 'aggressive' ? 1 : 0,
  ones: stance?.slug === 'exacting'
})

/** Honed: the dice of an attack at one more Proficiency. "3d8+2" at 3 is "4d8+2". */
export const oneMoreProficiency = (notation: string, proficiency: number) =>
  notation.replace(/(\d*)d(\d+)/g, (all, n: string, sides: string) => {
    const count = Number(n || 1)
    return count % proficiency ? all : `${count + count / proficiency}d${sides}`
  })
