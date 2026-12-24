/**
 * What an entry is, in a line, and the numbers it is looked up for. Its own page and its embed
 * card both read them here, so the two say the same.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { cap, TIER_LEVELS } from './collections'
import { all, bySlug } from './srd'

/** A number, or the word the SRD has in its place, and what it is. */
export type Figure = { name: string; value: string | number }

type Reader<C extends CollectionName> = {
  kind: (entity: Entity<C>) => string
  figures?: (entity: Entity<C>) => Figure[]
}

/** "Tier 2 armor, levels 2–4". */
const tiered = (tier: number, what: string) =>
  `Tier ${tier} ${what}, ${TIER_LEVELS[tier]?.toLowerCase()}`
/** A figure the entry may lack, shown only where it has one. */
const plus = (name: string, bonus: number | null | undefined): Figure[] =>
  bonus ? [{ name, value: `+${bonus}` }] : []
const rolled =
  (what: string) =>
  (loot: Entity<'items'>): string =>
    `${what}, ${loot.roll} on the ${loot.coreSet ? 'Core Set' : 'additional'} d60 table`

const READERS: { [C in CollectionName]?: Reader<C> } = {
  classes: {
    kind: () => 'Class',
    figures: c => [
      { name: 'Evasion', value: c.startingEvasion },
      { name: 'Hit Points', value: c.startingHitPoints }
    ]
  },
  subclasses: {
    kind: s => `${bySlug('classes', s.class)?.name ?? cap(s.class)} subclass`,
    figures: s =>
      s.spellcastTrait ? [{ name: 'Spellcast trait', value: cap(s.spellcastTrait) }] : []
  },
  ancestries: {
    kind: a => {
      const of = a.variantOf ? bySlug('ancestries', a.variantOf) : undefined
      return of ? `Kind of ${of.name}` : 'Ancestry'
    }
  },
  communities: { kind: () => 'Community' },
  transformations: { kind: () => 'Transformation' },
  domains: {
    kind: () => 'Domain',
    figures: d => [
      { name: 'Cards', value: all('domain-cards').filter(c => c.domain === d.slug).length }
    ]
  },
  'domain-cards': {
    kind: c => `${cap(c.domain)} ${c.type}`,
    figures: c => [
      { name: 'Level', value: c.level },
      { name: 'Recall Cost', value: c.recallCost }
    ]
  },
  beastforms: {
    kind: b => tiered(b.tier, 'beastform'),
    figures: b => [
      ...(b.traitBonus ? plus(cap(b.traitBonus.trait), b.traitBonus.bonus) : []),
      ...plus('Evasion', b.evasionBonus)
    ]
  },
  weapons: {
    kind: w => tiered(w.tier, `${w.slot} weapon`),
    figures: w => [
      { name: `${cap(w.damage.type)} damage`, value: w.damage.dice },
      { name: 'Trait', value: cap(w.trait) },
      { name: 'Range', value: w.range },
      { name: 'Burden', value: w.burden }
    ]
  },
  armor: {
    kind: a => tiered(a.tier, 'armor'),
    figures: a => [{ name: 'Armor Score', value: a.baseScore }]
  },
  items: { kind: rolled('Item') },
  consumables: { kind: rolled('Consumable') },
  adversaries: {
    kind: a =>
      tiered(
        a.tier,
        `${a.type.toLowerCase()} adversary${a.hordeHp ? ` (${a.hordeHp} for each HP)` : ''}`
      ),
    figures: a => [
      { name: 'Difficulty', value: a.difficulty },
      { name: 'Hit Points', value: a.hp ?? '—' },
      { name: 'Stress', value: a.stress ?? '—' }
    ]
  },
  environments: {
    kind: e => tiered(e.tier, `${e.type.toLowerCase()} environment`),
    // "Special (see …)": the feature it names is on the page.
    figures: e => [
      { name: 'Difficulty', value: typeof e.difficulty === 'number' ? e.difficulty : 'Special' }
    ]
  }
}

export const kindOf = <C extends CollectionName>(collection: C, entity: Entity<C>): string =>
  READERS[collection]?.kind(entity) ?? ''

export const figuresOf = <C extends CollectionName>(collection: C, entity: Entity<C>): Figure[] =>
  READERS[collection]?.figures?.(entity) ?? []

/** Where damage turns Major and Severe: an armor's or an adversary's. */
export function thresholdsOf(collection: CollectionName, entity: Entity<CollectionName>) {
  return collection === 'armor' || collection === 'adversaries'
    ? (entity as Entity<'armor'> | Entity<'adversaries'>).thresholds
    : undefined
}

/** A damage type as a table of weapons has it: "phy", "mag". */
export const shortDamage = (type: string): string =>
  type === 'physical' ? 'phy' : type === 'magic' ? 'mag' : 'phy/mag'
