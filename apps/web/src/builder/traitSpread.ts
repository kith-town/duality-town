/** The six traits: what each is rolled for, the spread the site suggests, and what is left to assign. */
import { type Character, TRAIT_POOL, TRAITS, type Trait } from './character'
import { find, type Subclass, type Weapon } from './data'
import { weaponOf } from './homebrew'

/** What each trait is rolled for, in the SRD's words. */
export const TRAIT_VERBS: Record<Trait, string> = {
  agility: 'Sprint, Leap, Maneuver',
  strength: 'Lift, Smash, Grapple',
  finesse: 'Control, Hide, Tinker',
  instinct: 'Perceive, Sense, Navigate',
  presence: 'Charm, Perform, Deceive',
  knowledge: 'Recall, Analyze, Comprehend'
}

/** A spread of the pool for this build, with what each trait's place rests on. */
export type TraitSuggestion = {
  traits: Record<Trait, number>
  /** What in the build uses each trait: a weapon, the Spellcast trait, a feature that names it. */
  reasons: Record<Trait, string[]>
  /** False when nothing chosen so far points at a trait, and the spread is only a general one. */
  fromBuild: boolean
}

/** The order ties fall in: the site's own choice, with no rule behind it. */
const TRAIT_TIEBREAK: Trait[] = [
  'agility',
  'instinct',
  'presence',
  'finesse',
  'knowledge',
  'strength'
]
/** A feature uses a trait when it asks for a roll with it or makes a weapon of it. */
const TRAIT_NAMED =
  /\b(Agility|Strength|Finesse|Instinct|Presence|Knowledge)(?= (?:Reaction Roll|Roll|weapon)\b)/g

/**
 * The site's own suggestion, worked out from the choices made so far: the trait
 * the primary weapon attacks with and the Spellcast trait come first, then the
 * secondary weapon's, then traits that chosen features name. It is not the
 * spread printed on the official character guides, which are not in the SRD.
 */
export function suggestTraits(c: Character): TraitSuggestion {
  const score = Object.fromEntries(TRAITS.map(t => [t, 0])) as Record<Trait, number>
  const reasons = Object.fromEntries(TRAITS.map(t => [t, [] as string[]])) as Record<
    Trait,
    string[]
  >
  const add = (t: string | undefined, points: number, reason: string) => {
    const trait = TRAITS.find(x => x === t)
    if (!trait) return
    score[trait] += points
    if (!reasons[trait].includes(reason)) reasons[trait].push(reason)
  }
  const cls = find.class(c.class)
  const subclass = find.subclass(c.subclass)
  const casts = subclass
    ? [subclass]
    : (cls?.subclasses ?? []).map(s => find.subclass(s)).filter((s): s is Subclass => !!s)
  const shared = new Set(casts.map(s => s.spellcastTrait)).size === 1
  for (const s of casts)
    add(
      s.spellcastTrait,
      subclass || shared ? 4 : 2,
      subclass || shared ? 'Spellcast' : `Spellcast (${s.name})`
    )
  const weaponTrait = (w: Weapon | undefined) =>
    w?.trait === 'spellcast' ? (shared ? casts[0]?.spellcastTrait : undefined) : w?.trait
  const primary = weaponOf(c, c.primary)
  const secondary = weaponOf(c, c.secondary)
  add(weaponTrait(primary), 4, primary?.name ?? '')
  add(weaponTrait(secondary), 1.5, secondary?.name ?? '')
  const first = find.ancestry(c.ancestry)
  const second = find.ancestry(c.ancestry2) ?? first
  const features = [
    cls?.hopeFeature,
    ...(cls?.classFeatures ?? []),
    ...(subclass?.foundation ?? []),
    first?.features[0],
    second?.features[1],
    ...(find.community(c.community)?.features ?? []),
    ...c.cards.map(slug => find.card(slug))
  ]
  for (const f of features) {
    if (!f) continue
    for (const t of new Set([...f.text.matchAll(TRAIT_NAMED)].map(m => m[1]?.toLowerCase())))
      add(t, 1, f.name)
  }
  const fromBuild = TRAITS.some(t => score[t] > 0)
  const order = [...TRAITS].sort(
    (a, b) => score[b] - score[a] || TRAIT_TIEBREAK.indexOf(a) - TRAIT_TIEBREAK.indexOf(b)
  )
  const traits = Object.fromEntries(order.map((t, i) => [t, TRAIT_POOL[i]])) as Record<
    Trait,
    number
  >
  return { traits, reasons, fromBuild }
}

/** The pool values not yet assigned, in pool order. */
export function traitsLeft(c: Character): number[] {
  const left: number[] = [...TRAIT_POOL]
  for (const t of TRAITS) {
    const v = c.traits[t]
    const i = v === null ? -1 : left.indexOf(v)
    if (i >= 0) left.splice(i, 1)
  }
  return left
}
