/**
 * The SRD as the bot shows it: one index of every entry for search and
 * autocomplete, and one card per entry, linking its page on duality.town.
 */
import {
  all,
  COLLECTIONS,
  type CollectionName,
  EDITION,
  type Entity,
  type Feature,
} from 'daggerheart-reference'
import { ACCENT, type Button, type Card, DOMAIN_ACCENT, FINE_PRINT } from './components'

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
  environments: 'Environment',
}

export type Entry = { collection: CollectionName; slug: string; name: string }

/** `collection/slug`: the value an autocomplete choice carries. */
export const keyOf = (e: Pick<Entry, 'collection' | 'slug'>) => `${e.collection}/${e.slug}`

export function urlOf(e: Pick<Entry, 'collection' | 'slug'>, site = SITE): string {
  return `${site}/${EDITION.version}/${e.collection}/${e.slug}/`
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
  return entries().find((e) => e.collection === collection && e.slug === slug)
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '')

/**
 * Entries whose name matches `query`, best first: the exact name, then names
 * that start with it, then names with a word that starts with it, then anywhere.
 */
export function search(query: string, limit = 25): Entry[] {
  const q = norm(query.trim())
  if (!q) return []
  const scored: [number, Entry][] = []
  for (const e of entries()) {
    const n = norm(e.name)
    const score =
      n === q ? 0 : n.startsWith(q) ? 1 : n.includes(` ${q}`) ? 2 : n.includes(q) ? 3 : -1
    if (score >= 0) scored.push([score, e])
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length)
  return scored.slice(0, limit).map(([, e]) => e)
}

/** What a typed value names: an autocomplete key, else the best search hit. */
export function resolve(input: string): Entry | undefined {
  return byKey(input) ?? search(input, 1)[0]
}

/** The choice an autocomplete offers: `Bard · Class`. */
export function choiceOf(e: Entry): { name: string; value: string } {
  return { name: `${e.name} · ${KIND[e.collection]}`.slice(0, 100), value: keyOf(e) }
}

// ---- Markdown, as Discord reads it ---------------------------------------------------------

/** Discord has no tables: a table becomes one line per row, its cells joined. */
export function discordMarkdown(md: string): string {
  return md
    .split('\n')
    .filter((line) => !/^\|?\s*:?-{2,}/.test(line.trim()))
    .map((line) =>
      line.trim().startsWith('|')
        ? line
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
            .join(' · ')
        : line,
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function feature(f: Feature): string {
  const kind = f.kind ? ` - ${cap(f.kind)}` : ''
  return `**${f.name}${kind}:** ${f.text}`
}

const features = (fs: Feature[]) => fs.map(feature).join('\n')

const nameOf = <C extends CollectionName>(c: C, slug: string) =>
  all(c).find((e) => e.slug === slug)?.name ?? slug

/** An entry's facts line and body, by collection. */
function describe(
  collection: CollectionName,
  e: Entity<CollectionName>,
): { facts: string[]; body: string } {
  switch (collection) {
    case 'rules': {
      const r = e as Entity<'rules'>
      return { facts: [r.chapter], body: r.body }
    }
    case 'domains':
      return { facts: [], body: (e as Entity<'domains'>).description }
    case 'domain-cards': {
      const c = e as Entity<'domain-cards'>
      return {
        facts: [
          `Level ${c.level} ${nameOf('domains', c.domain)} ${c.type}`,
          `Recall Cost ${c.recallCost}`,
        ],
        body: c.text,
      }
    }
    case 'classes': {
      const c = e as Entity<'classes'>
      return {
        facts: [
          `Domains ${c.domains.map((d) => nameOf('domains', d)).join(' & ')}`,
          `Evasion ${c.startingEvasion}`,
          `Hit Points ${c.startingHitPoints}`,
        ],
        body: [
          c.description,
          `**Subclasses:** ${c.subclasses.map((s) => nameOf('subclasses', s)).join(', ')}`,
          `### Hope feature\n${feature(c.hopeFeature)}`,
          `### Class features\n${features(c.classFeatures)}`,
        ].join('\n\n'),
      }
    }
    case 'subclasses': {
      const s = e as Entity<'subclasses'>
      return {
        facts: [
          `${nameOf('classes', s.class)} subclass`,
          ...(s.spellcastTrait ? [`Spellcast: ${cap(s.spellcastTrait)}`] : []),
        ],
        body: [
          s.description,
          `### Foundation\n${features(s.foundation)}`,
          `### Specialization\n${features(s.specialization)}`,
          `### Mastery\n${features(s.mastery)}`,
        ].join('\n\n'),
      }
    }
    case 'beastforms': {
      const b = e as Entity<'beastforms'>
      const facts = [`Tier ${b.tier}`]
      if (b.traitBonus) facts.push(`${cap(b.traitBonus.trait)} +${b.traitBonus.bonus}`)
      if (b.evasionBonus) facts.push(`Evasion +${b.evasionBonus}`)
      if (b.attack)
        facts.push(
          `${b.attack.range} ${cap(b.attack.trait)} ${b.attack.damage} ${b.attack.damageType}`,
        )
      return {
        facts,
        body: [
          `*${b.examples}*`,
          ...(b.advantages?.length ? [`**Gain advantage on:** ${b.advantages.join(', ')}`] : []),
          features(b.features),
        ].join('\n\n'),
      }
    }
    case 'ancestries':
    case 'transformations': {
      const a = e as Entity<'ancestries'>
      return { facts: [], body: [a.description, features(a.features)].join('\n\n') }
    }
    case 'communities': {
      const c = e as Entity<'communities'>
      return {
        facts: [c.adjectives.join(', ')],
        body: [c.description, features(c.features)].join('\n\n'),
      }
    }
    case 'weapons': {
      const w = e as Entity<'weapons'>
      return {
        facts: [
          `Tier ${w.tier} ${w.slot}`,
          cap(w.trait),
          w.range,
          `${w.damage.dice} ${w.damage.type}`,
          w.burden,
        ],
        body: w.feature ? `**${w.feature.name}:** ${w.feature.text}` : '',
      }
    }
    case 'armor': {
      const a = e as Entity<'armor'>
      return {
        facts: [
          `Tier ${a.tier}`,
          `Thresholds ${a.thresholds.major} / ${a.thresholds.severe}`,
          `Base Score ${a.baseScore}`,
        ],
        body: a.feature ? `**${a.feature.name}:** ${a.feature.text}` : '',
      }
    }
    case 'items':
    case 'consumables': {
      const l = e as Entity<'items'>
      return {
        facts: [
          `Loot roll ${String(l.roll).padStart(2, '0')}`,
          l.coreSet ? 'Core Set' : 'Expansion Set',
        ],
        body: l.text,
      }
    }
    case 'adversaries': {
      const a = e as Entity<'adversaries'>
      const t = a.thresholds
      const facts = [
        `Tier ${a.tier} ${a.type}${a.hordeHp ? ` (${a.hordeHp}/HP)` : ''}`,
        `Difficulty ${a.difficulty}`,
        `Thresholds ${t.major ?? 'None'} / ${t.severe ?? 'None'}`,
        `HP ${a.hp ?? '–'}`,
        `Stress ${a.stress ?? '–'}`,
      ]
      const atk = a.attack
      return {
        facts,
        body: [
          `*${a.description}*\n**Motives & Tactics:** ${a.motives}`,
          `**ATK ${atk.modifier}** | **${atk.name}:** ${atk.range} | ${atk.damage} ${atk.damageType}`,
          ...(a.experiences?.length ? [`**Experience:** ${a.experiences.join(', ')}`] : []),
          `### Features\n${features(a.features)}`,
        ].join('\n\n'),
      }
    }
    case 'environments': {
      const v = e as Entity<'environments'>
      return {
        facts: [`Tier ${v.tier} ${v.type}`, `Difficulty ${v.difficulty}`],
        body: [
          `*${v.description}*\n**Impulses:** ${v.impulses}`,
          `**Potential Adversaries:** ${v.potentialAdversaries}`,
          `### Features\n${features(v.features)}`,
        ].join('\n\n'),
      }
    }
  }
}

export function entityOf(entry: Entry): Entity<CollectionName> | undefined {
  return all(entry.collection).find((e) => e.slug === entry.slug)
}

function accentOf(collection: CollectionName, e: Entity<CollectionName>): number {
  if (collection === 'domain-cards')
    return DOMAIN_ACCENT[(e as Entity<'domain-cards'>).domain] ?? ACCENT.plum
  if (collection === 'domains') return DOMAIN_ACCENT[e.slug] ?? ACCENT.plum
  if (collection === 'classes')
    return DOMAIN_ACCENT[(e as Entity<'classes'>).domains[0]] ?? ACCENT.plum
  return ACCENT.plum
}

/** An entry's card: kicker, name, facts, its SRD text, its page, and a link to it. */
export function entryCard(entry: Entry, buttons: Button[] = []): Card | null {
  const e = entityOf(entry)
  if (!e) return null
  const { facts, body } = describe(entry.collection, e)
  return {
    accent: accentOf(entry.collection, e),
    blocks: [
      { kind: 'text', content: `-# ${KIND[entry.collection].toUpperCase()}` },
      {
        kind: 'text',
        content: [`## ${e.name}`, ...(facts.length ? [facts.join(' · ')] : [])].join('\n'),
      },
      ...(body ? [{ kind: 'text' as const, content: discordMarkdown(body) }] : []),
      { kind: 'text', content: `-# ${e.source.book} p.${e.source.page} · ${FINE_PRINT}` },
      {
        kind: 'buttons',
        buttons: [{ label: 'Open on Duality.town', url: urlOf(entry) }, ...buttons],
      },
    ],
  }
}

// ---- Loot (SRD 2.0 p.75, p.80) ------------------------------------------------------------

export type LootTable = 'items' | 'items-expansion' | 'consumables' | 'consumables-expansion'

export const LOOT_TABLES: { value: LootTable; name: string }[] = [
  { value: 'items', name: 'Items (Core Set)' },
  { value: 'items-expansion', name: 'Items (Expansion Set)' },
  { value: 'consumables', name: 'Consumables (Core Set)' },
  { value: 'consumables-expansion', name: 'Consumables (Expansion Set)' },
]

/** The SRD's rarities: how many d12s to roll and sum. */
export const RARITY_DICE: { value: number; name: string }[] = [
  { value: 1, name: '1d12 · Common' },
  { value: 2, name: '2d12 · Common or Uncommon' },
  { value: 3, name: '3d12 · Uncommon or Rare' },
  { value: 4, name: '4d12 · Rare or Legendary' },
  { value: 5, name: '5d12 · Legendary' },
]

/** The entry a loot roll lands on. */
export function lootEntry(table: LootTable, roll: number): Entry | undefined {
  const collection = table.startsWith('items') ? 'items' : 'consumables'
  const core = !table.endsWith('-expansion')
  const hit = all(collection).find((l) => l.roll === roll && l.coreSet === core)
  return hit ? { collection, slug: hit.slug, name: hit.name } : undefined
}
