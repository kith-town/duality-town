/**
 * The SRD as the bot shows it: one index of every entry for search and
 * autocomplete, and one card per entry, linking its page on duality.town.
 */

import { findRow, type TableRows } from '@randsum/games/tables'
import {
  withPlaytest as all,
  COLLECTIONS,
  type CollectionName,
  type Entity,
  type Feature,
  isPlaytest
} from 'daggerheart-reference'
import { cap } from '../../web/src/lib/words'
import {
  ACCENT,
  type Button,
  type Card,
  DOMAIN_ACCENT,
  FOOTER,
  sourceLine,
  stats,
  title
} from './components'
import { prepareSearch, rankSearch, type Searchable } from './search'

export const SITE = 'https://duality.town'

/** Each collection's label, singular, for a card's kicker and an autocomplete choice. */
export const KIND: Record<CollectionName, string> = {
  rules: 'Rules',
  domains: 'Domain',
  'domain-cards': 'Domain card',
  classes: 'Class',
  subclasses: 'Subclass',
  beastforms: 'Beastform',
  ancestries: 'Ancestry',
  communities: 'Community',
  transformations: 'Transformation',
  weapons: 'Weapon',
  armor: 'Armor',
  items: 'Item',
  consumables: 'Consumable',
  adversaries: 'Adversary',
  environments: 'Environment'
}

export type Entry = { collection: CollectionName; slug: string; name: string }

/** `collection/slug`: the value an autocomplete choice carries. */
export const keyOf = (e: Pick<Entry, 'collection' | 'slug'>) => `${e.collection}/${e.slug}`

export function urlOf(e: Pick<Entry, 'collection' | 'slug'>, site = SITE): string {
  return `${site}/${e.collection}/${e.slug}/`
}

let index: Entry[] | null = null

/** Every entry, in collection order. Built on first use (never at module scope on workerd). */
export function entries(): Entry[] {
  if (!index) {
    index = []
    for (const collection of Object.keys(COLLECTIONS) as CollectionName[])
      for (const e of all(collection)) index.push({ collection, slug: e.slug, name: e.name })
  }
  return index
}

export function byKey(key: string): Entry | undefined {
  const [collection, slug] = key.split('/')
  return entries().find(e => e.collection === collection && e.slug === slug)
}

let searchable: Searchable<Entry>[] | undefined

/**
 * Entries whose name matches `query`, best first, on the site's own ranking
 * (`./search.ts`, the kit's): the bot's lookup finds what the site's ⌘K finds.
 */
export function search(query: string, limit = 25, typos = true): Entry[] {
  searchable ??= prepareSearch(entries(), e => e.name)
  return rankSearch(searchable, query, limit, typos)
}

/** What a typed value names: an autocomplete key, else the best search hit. */
export function resolve(input: string): Entry | undefined {
  // A slip is forgiven in the autocomplete's list, never in a typed answer.
  return byKey(input) ?? search(input, 1, false)[0]
}

/** The choice an autocomplete offers: `Bard · Class`. */
export function choiceOf(e: Entry): { name: string; value: string } {
  const entity = entityOf(e)
  const tag = entity && isPlaytest(entity) ? ' · Playtest' : ''
  return { name: `${e.name} · ${KIND[e.collection]}${tag}`.slice(0, 100), value: keyOf(e) }
}

// ---- Markdown, as Discord reads it ---------------------------------------------------------

/** Discord has no tables: a table becomes one line per row, its cells joined. */
export function discordMarkdown(md: string): string {
  return md
    .split('\n')
    .filter(line => !/^\|?\s*:?-{2,}/.test(line.trim()))
    .map(line =>
      line.trim().startsWith('|')
        ? line
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map(c => c.trim())
            .filter(Boolean)
            .join(' · ')
        : line
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
}

function feature(f: Feature): string {
  const kind = f.kind ? ` - ${cap(f.kind)}` : ''
  return `**${f.name}${kind}:** ${f.text}`
}

const features = (fs: Feature[]) => fs.map(feature).join('\n')

const nameOf = <C extends CollectionName>(c: C, slug: string) =>
  all(c).find(e => e.slug === slug)?.name ?? slug

/**
 * An entry, by collection: `meta` says what it is (the title's small line),
 * `stats` are its numbers (bold labels, one line), `body` is its SRD text.
 */
export type Described = { meta: string[]; stats: string; body: string }

/** An entry from The Void says so first, in its card's title line and in a list. */
function describe(collection: CollectionName, e: Entity<CollectionName>): Described {
  const d = describeEntry(collection, e)
  return isPlaytest(e) ? { ...d, meta: ['Playtest', ...d.meta] } : d
}

function describeEntry(collection: CollectionName, e: Entity<CollectionName>): Described {
  switch (collection) {
    case 'rules': {
      const r = e as Entity<'rules'>
      return { meta: ['Rules', r.chapter], stats: '', body: r.body }
    }
    case 'domains':
      return { meta: ['Domain'], stats: '', body: (e as Entity<'domains'>).description }
    case 'domain-cards': {
      const c = e as Entity<'domain-cards'>
      return {
        meta: [`Level ${c.level} ${nameOf('domains', c.domain)} ${cap(c.type)}`],
        stats: stats([['Recall Cost', c.recallCost]]),
        body: c.text
      }
    }
    case 'classes': {
      const c = e as Entity<'classes'>
      return {
        meta: ['Class', c.domains.map(d => nameOf('domains', d)).join(' & ')],
        stats: stats([
          ['Evasion', c.startingEvasion],
          ['Hit Points', c.startingHitPoints]
        ]),
        body: [
          c.description,
          `**Subclasses:** ${c.subclasses.map(s => nameOf('subclasses', s)).join(', ')}`,
          `### Hope feature\n${feature(c.hopeFeature)}`,
          `### Class features\n${features(c.classFeatures)}`
        ].join('\n\n')
      }
    }
    case 'subclasses': {
      const s = e as Entity<'subclasses'>
      return {
        meta: [`${nameOf('classes', s.class)} subclass`],
        stats: stats([['Spellcast', s.spellcastTrait ? cap(s.spellcastTrait) : null]]),
        body: [
          s.description,
          `### Foundation\n${features(s.foundation)}`,
          `### Specialization\n${features(s.specialization)}`,
          `### Mastery\n${features(s.mastery)}`
        ]
          .filter(Boolean)
          .join('\n\n')
      }
    }
    case 'beastforms': {
      const b = e as Entity<'beastforms'>
      return {
        meta: [`Tier ${b.tier} Beastform`],
        stats: stats([
          [
            b.traitBonus ? cap(b.traitBonus.trait) : '',
            b.traitBonus ? `+${b.traitBonus.bonus}` : null
          ],
          ['Evasion', b.evasionBonus ? `+${b.evasionBonus}` : null],
          [
            'Attack',
            b.attack
              ? `${b.attack.range} · ${cap(b.attack.trait)} · ${b.attack.damage} ${b.attack.damageType}`
              : null
          ]
        ]),
        body: [
          `*${b.examples}*`,
          ...(b.advantages?.length ? [`**Gain advantage on:** ${b.advantages.join(', ')}`] : []),
          features(b.features)
        ].join('\n\n')
      }
    }
    case 'ancestries':
    case 'transformations': {
      const a = e as Entity<'ancestries'>
      return {
        meta: [KIND[collection]],
        stats: '',
        body: [a.description, features(a.features)].join('\n\n')
      }
    }
    case 'communities': {
      const c = e as Entity<'communities'>
      return {
        meta: ['Community', c.adjectives.join(', ')],
        stats: '',
        body: [c.description, features(c.features)].join('\n\n')
      }
    }
    case 'weapons': {
      const w = e as Entity<'weapons'>
      return {
        meta: [`Tier ${w.tier} ${cap(w.slot)} Weapon`],
        stats: stats([
          ['Trait', cap(w.trait)],
          ['Range', w.range],
          ['Damage', `${w.damage.dice} ${w.damage.type}`],
          ['Burden', w.burden]
        ]),
        body: w.feature ? `**${w.feature.name}:** ${w.feature.text}` : ''
      }
    }
    case 'armor': {
      const a = e as Entity<'armor'>
      return {
        meta: [`Tier ${a.tier} Armor`],
        stats: stats([
          ['Thresholds', `${a.thresholds.major} / ${a.thresholds.severe}`],
          ['Base Score', a.baseScore]
        ]),
        body: a.feature ? `**${a.feature.name}:** ${a.feature.text}` : ''
      }
    }
    case 'items':
    case 'consumables': {
      const l = e as Entity<'items'>
      return {
        meta: [KIND[collection], l.coreSet ? 'Core Set' : 'Expansion Set'],
        stats: stats([['Loot roll', String(l.roll).padStart(2, '0')]]),
        body: l.text
      }
    }
    case 'adversaries': {
      const a = e as Entity<'adversaries'>
      const t = a.thresholds
      const atk = a.attack
      return {
        meta: [`Tier ${a.tier} ${a.type}${a.hordeHp ? ` (${a.hordeHp}/HP)` : ''} Adversary`],
        stats: [
          stats([
            ['Difficulty', a.difficulty],
            ['Thresholds', `${t.major ?? 'None'} / ${t.severe ?? 'None'}`],
            ['HP', a.hp ?? '–'],
            ['Stress', a.stress ?? '–']
          ]),
          `**ATK** ${atk.modifier} · **${atk.name}** ${atk.range} · ${atk.damage} ${atk.damageType}`
        ].join('\n'),
        body: [
          `*${a.description}*\n**Motives & Tactics:** ${a.motives}`,
          ...(a.experiences?.length ? [`**Experience:** ${a.experiences.join(', ')}`] : []),
          `### Features\n${features(a.features)}`
        ].join('\n\n')
      }
    }
    case 'environments': {
      const v = e as Entity<'environments'>
      return {
        meta: [`Tier ${v.tier} ${v.type} Environment`],
        stats: stats([['Difficulty', v.difficulty]]),
        body: [
          `*${v.description}*\n**Impulses:** ${v.impulses}`,
          `**Potential Adversaries:** ${v.potentialAdversaries}`,
          `### Features\n${features(v.features)}`
        ].join('\n\n')
      }
    }
  }
}

/** The small line under an entry's name, for lists that name many entries. */
export function metaOf(entry: Entry): string {
  const e = entityOf(entry)
  return e ? describe(entry.collection, e).meta.join(' · ') : KIND[entry.collection]
}

export function entityOf(entry: Entry): Entity<CollectionName> | undefined {
  return all(entry.collection).find(e => e.slug === entry.slug)
}

function accentOf(collection: CollectionName, e: Entity<CollectionName>): number {
  if (collection === 'domain-cards')
    return DOMAIN_ACCENT[(e as Entity<'domain-cards'>).domain] ?? ACCENT.plum
  if (collection === 'domains') return DOMAIN_ACCENT[e.slug] ?? ACCENT.plum
  if (collection === 'classes')
    return DOMAIN_ACCENT[(e as Entity<'classes'>).domains[0]] ?? ACCENT.plum
  return ACCENT.plum
}

/** An entry's card: its name and what it is, its numbers, its SRD text, its page, and a link. */
export function entryCard(entry: Entry, buttons: Button[] = []): Card | null {
  const e = entityOf(entry)
  if (!e) return null
  const d = describe(entry.collection, e)
  return {
    accent: accentOf(entry.collection, e),
    blocks: [
      { kind: 'text', content: [title(e.name, d.meta), d.stats].filter(Boolean).join('\n') },
      ...(d.body
        ? [
            { kind: 'separator' as const },
            { kind: 'text' as const, content: discordMarkdown(d.body) }
          ]
        : []),
      { kind: 'separator' },
      { kind: 'text', content: sourceLine(e.source) },
      {
        kind: 'buttons',
        buttons: [{ label: 'Open on Duality.town', url: urlOf(entry) }, ...buttons]
      },
      FOOTER
    ]
  }
}

// ---- Loot (SRD 2.0 p.75, p.80) ------------------------------------------------------------

export type LootTable = 'items' | 'items-expansion' | 'consumables' | 'consumables-expansion'

export const LOOT_TABLES: { value: LootTable; name: string }[] = [
  { value: 'items', name: 'Items (Core Set)' },
  { value: 'items-expansion', name: 'Items (Expansion Set)' },
  { value: 'consumables', name: 'Consumables (Core Set)' },
  { value: 'consumables-expansion', name: 'Consumables (Expansion Set)' }
]

/** The SRD's rarities: how many d12s to roll and sum. */
export const RARITY_DICE: { value: number; name: string }[] = [
  { value: 1, name: '1d12 · Common' },
  { value: 2, name: '2d12 · Common or Uncommon' },
  { value: 3, name: '3d12 · Uncommon or Rare' },
  { value: 4, name: '4d12 · Rare or Legendary' },
  { value: 5, name: '5d12 · Legendary' }
]

/** A loot table's rows by the total each lands on, as `@randsum/games/tables` reads them. */
export function lootRows(table: LootTable): TableRows<Entry> {
  const collection = table.startsWith('items') ? 'items' : 'consumables'
  const core = !table.endsWith('-expansion')
  return Object.fromEntries(
    all(collection)
      .filter(l => l.coreSet === core)
      .map(l => [String(l.roll), { collection, slug: l.slug, name: l.name }])
  )
}

/** The entry a loot roll lands on. */
export function lootEntry(table: LootTable, roll: number): Entry | undefined {
  return findRow(lootRows(table), roll)?.row
}
