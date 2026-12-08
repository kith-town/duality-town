/**
 * The reference lists' power tools: filter chips by field, side-by-side compare, and the
 * domain cards' deck view. The pages render the chips and tag each row with `data-f`; the
 * page script narrows rows with `matches`. Compare reads the rows that `compareTable` builds.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { COMPARE_MAX, type CompareTable, type Facet } from './listFilter'
import { all, ref } from './srd'

export type { CompareTable }
export { COMPARE_MAX }

/** `Very Close` → `very-close`: a token value never holds a space. */
export const tokenOf = (s: string | number) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const TIERS = [1, 2, 3, 4]
const tierFacet: Facet = {
  key: 'tier',
  label: 'Tier',
  values: TIERS.map((t) => ({ value: String(t), label: String(t) })),
}
/** Distinct values in a fixed order, or sorted. */
const facetOf = (key: string, label: string, values: string[], order?: string[]): Facet => {
  const set = [...new Set(values)]
  const sorted = order ? order.filter((v) => set.includes(v)) : set.sort()
  return { key, label, values: sorted.map((v) => ({ value: tokenOf(v), label: cap(v) })) }
}
const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far']

/** The chip groups for a collection's list page, in the order they show. */
export function facetsFor(collection: CollectionName): Facet[] {
  switch (collection) {
    case 'adversaries':
      return [
        tierFacet,
        facetOf(
          'type',
          'Type',
          all('adversaries').map((a) => a.type),
        ),
      ]
    case 'environments':
      return [
        tierFacet,
        facetOf(
          'type',
          'Type',
          all('environments').map((e) => e.type),
        ),
      ]
    case 'weapons': {
      const w = all('weapons')
      return [
        facetOf('slot', 'Slot', ['primary', 'secondary']),
        tierFacet,
        facetOf(
          'trait',
          'Trait',
          w.map((x) => x.trait),
        ),
        facetOf(
          'range',
          'Range',
          w.map((x) => x.range),
          RANGES,
        ),
        facetOf(
          'burden',
          'Burden',
          w.map((x) => x.burden),
        ),
        facetOf(
          'damage',
          'Damage',
          w.map((x) => x.damage.type),
        ),
      ]
    }
    case 'armor':
    case 'beastforms':
      return [tierFacet]
    case 'domain-cards': {
      const cards = all('domain-cards')
      return [
        {
          key: 'class',
          label: 'Class',
          values: all('classes').map((c) => ({ value: c.slug, label: c.name })),
        },
        facetOf(
          'domain',
          'Domain',
          cards.map((c) => c.domain),
        ),
        {
          key: 'level',
          label: 'Level',
          values: Array.from({ length: 10 }, (_, i) => ({
            value: String(i + 1),
            label: String(i + 1),
          })),
        },
        facetOf(
          'type',
          'Type',
          cards.map((c) => c.type),
        ),
      ]
    }
    default:
      return []
  }
}

/** The classes whose domains hold a domain: a card is in those classes' decks. */
export function classesOfDomain(domain: string): string[] {
  return all('classes')
    .filter((c) => c.domains.includes(domain))
    .map((c) => c.slug)
}

/** A row's `data-f`. Entities of collections without chips carry none. */
export function tokensFor<C extends CollectionName>(collection: C, entity: Entity<C>): string {
  const e = entity as Record<string, unknown>
  const t: string[] = []
  if (typeof e.tier === 'number') t.push(`tier:${e.tier}`)
  if (collection === 'adversaries' || collection === 'environments')
    t.push(`type:${tokenOf(e.type as string)}`)
  if (collection === 'weapons') {
    const w = entity as Entity<'weapons'>
    t.push(
      `slot:${w.slot}`,
      `trait:${w.trait}`,
      `range:${tokenOf(w.range)}`,
      `burden:${tokenOf(w.burden)}`,
      `damage:${tokenOf(w.damage.type)}`,
    )
  }
  if (collection === 'domain-cards') {
    const c = entity as Entity<'domain-cards'>
    t.push(
      `domain:${c.domain}`,
      `level:${c.level}`,
      `type:${c.type}`,
      ...classesOfDomain(c.domain).map((k) => `class:${k}`),
    )
  }
  return t.join(' ')
}

/**
 * Collections whose list page lets you pick entries to compare side by side: all of them.
 * The dialog shows the picks' cards (components/SrdCard.astro) by default; these specs
 * are its Table mode.
 */
export const COMPARABLE = [
  'classes',
  'subclasses',
  'ancestries',
  'communities',
  'transformations',
  'beastforms',
  'domains',
  'domain-cards',
  'weapons',
  'armor',
  'items',
  'consumables',
  'adversaries',
  'environments',
] as const
export type Comparable = (typeof COMPARABLE)[number]
export const isComparable = (c: CollectionName): c is Comparable =>
  (COMPARABLE as readonly string[]).includes(c)

/** Markdown emphasis out: the cells are plain text. */
const plain = (s: string) => s.replace(/[*_]/g, '')
const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))
const dmg = (t: string) => (t === 'physical' ? 'phy' : t === 'magic' ? 'mag' : 'phy/mag')
const feature = (f?: { name: string; text: string } | null) =>
  f ? `${f.name}: ${plain(f.text)}` : '—'
const names = (fs: { name: string }[]) => (fs.length ? fs.map((f) => f.name).join('\n') : '—')
const features = (fs: { name: string; text: string }[]) =>
  fs.length
    ? fs.map((f) => (f.name ? `${f.name}: ${plain(f.text)}` : plain(f.text))).join('\n\n')
    : '—'
const firstPara = (s: string) => plain(s.split(/\n\s*\n/)[0] ?? '').trim()
const heritage = {
  rows: ['Description', 'Features'],
  cells: (h: { description: string; features: { name: string; text: string }[] }) => [
    firstPara(h.description),
    features(h.features),
  ],
}
const loot = {
  rows: ['Table', 'd60', 'Effect'],
  cells: (x: Entity<'items'>) => [
    x.coreSet ? 'Core Set' : 'Additional',
    String(x.roll),
    plain(x.text),
  ],
}

const SPECS: { [C in Comparable]: { rows: string[]; cells: (e: Entity<C>) => string[] } } = {
  classes: {
    rows: [
      'Domains',
      'Evasion',
      'HP',
      'Class Items',
      'Hope Feature',
      'Class Features',
      'Subclasses',
    ],
    cells: (c) => [
      c.domains.map(cap).join(' & '),
      String(c.startingEvasion),
      String(c.startingHitPoints),
      c.classItems,
      feature(c.hopeFeature),
      names(c.classFeatures),
      c.subclasses.map((s) => all('subclasses').find((x) => x.slug === s)?.name ?? s).join('\n'),
    ],
  },
  subclasses: {
    rows: ['Class', 'Spellcast', 'Foundation', 'Specialization', 'Mastery'],
    cells: (s) => [
      all('classes').find((c) => c.slug === s.class)?.name ?? s.class,
      s.spellcastTrait ? cap(s.spellcastTrait) : '—',
      names(s.foundation),
      names(s.specialization),
      names(s.mastery),
    ],
  },
  ancestries: heritage,
  communities: heritage,
  transformations: heritage,
  domains: {
    rows: ['Description', 'Classes', 'Cards'],
    cells: (d) => [
      firstPara(d.description),
      all('classes')
        .filter((c) => c.domains.includes(d.slug))
        .map((c) => c.name)
        .join('\n'),
      String(all('domain-cards').filter((c) => c.domain === d.slug).length),
    ],
  },
  'domain-cards': {
    rows: ['Domain', 'Level', 'Type', 'Recall', 'Text'],
    cells: (c) => [
      cap(c.domain),
      String(c.level),
      cap(c.type),
      String(c.recallCost),
      plain(c.text),
    ],
  },
  items: loot,
  consumables: loot,
  adversaries: {
    rows: [
      'Tier',
      'Type',
      'Difficulty',
      'Thresholds',
      'HP',
      'Stress',
      'Attack',
      'Experience',
      'Motives & Tactics',
      'Features',
    ],
    cells: (a) => [
      String(a.tier),
      a.hordeHp ? `${a.type} (${a.hordeHp}/HP)` : a.type,
      String(a.difficulty),
      `${dash(a.thresholds.major)}/${dash(a.thresholds.severe)}`,
      dash(a.hp),
      dash(a.stress),
      `${a.attack.modifier} ${a.attack.name}\n${a.attack.range} · ${a.attack.damage} ${a.attack.direct ? 'direct ' : ''}${dmg(a.attack.damageType)}`,
      a.experiences?.length ? a.experiences.join('\n') : '—',
      a.motives,
      names(a.features),
    ],
  },
  environments: {
    rows: ['Tier', 'Type', 'Difficulty', 'Impulses', 'Potential Adversaries', 'Features'],
    cells: (e) => [
      String(e.tier),
      e.type,
      String(e.difficulty),
      e.impulses,
      dash(e.potentialAdversaries),
      names(e.features),
    ],
  },
  weapons: {
    rows: ['Slot', 'Tier', 'Trait', 'Range', 'Damage', 'Burden', 'Feature'],
    cells: (w) => [
      cap(w.slot),
      String(w.tier),
      cap(w.trait),
      w.range,
      `${w.damage.dice} ${dmg(w.damage.type)}`,
      w.burden,
      feature(w.feature),
    ],
  },
  armor: {
    rows: ['Tier', 'Thresholds', 'Armor Score', 'Feature'],
    cells: (a) => [
      String(a.tier),
      `${a.thresholds.major}/${a.thresholds.severe}`,
      String(a.baseScore),
      feature(a.feature),
    ],
  },
  beastforms: {
    rows: ['Tier', 'Examples', 'Trait', 'Evasion', 'Attack', 'Advantages', 'Features'],
    cells: (b) => [
      String(b.tier),
      b.examples,
      b.traitBonus ? `${cap(b.traitBonus.trait)} +${b.traitBonus.bonus}` : '—',
      b.evasionBonus ? `+${b.evasionBonus}` : '—',
      b.attack ? `${b.attack.range} · ${b.attack.damage} ${dmg(b.attack.damageType)}` : '—',
      b.advantages?.length ? b.advantages.map(cap).join(', ') : '—',
      names(b.features),
    ],
  },
}

/** Everything the compare dialog shows for a collection, keyed by slug. */
export function compareTable<C extends Comparable>(collection: C): CompareTable {
  const spec = SPECS[collection] as { rows: string[]; cells: (e: Entity<C>) => string[] }
  return {
    rows: spec.rows,
    items: Object.fromEntries(
      all(collection).map((e) => [
        e.slug,
        { name: e.name, href: ref(collection, e.slug), cells: spec.cells(e) },
      ]),
    ),
  }
}
