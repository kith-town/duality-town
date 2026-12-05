/**
 * The shape of every SRD entity. One schema per collection in `data/`; the
 * collection name is the file name and the URL segment (`/classes/bard/`).
 *
 * Every entity carries `source` (which SRD edition and page it came from) so a
 * reader can check the site against the book, and `slug`, the only id links use.
 * Rules text is Markdown: `**bold**`, `*italic*`, `- ` lists, `###` headings and tables.
 */
import { z } from 'zod'

export const Source = z.object({
  /** e.g. "SRD 2.0" */
  book: z.string(),
  page: z.number().int().positive(),
})

const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const Markdown = z.string()
const Tier = z.number().int().min(1).max(4)
const Trait = z.enum(['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'])
const Range = z.enum(['Melee', 'Very Close', 'Close', 'Far', 'Very Far'])
const DamageType = z.enum(['physical', 'magic', 'physical or magic'])

const base = { slug: Slug, name: z.string().min(1), source: Source }

/** A named rules feature: a class feature, ancestry feature, adversary feature. */
export const Feature = z.object({
  name: z.string(),
  /** Adversary and environment features: as the SRD tags them. */
  kind: z.enum(['passive', 'action', 'reaction', 'fear', 'evolution']).optional(),
  text: Markdown,
})
export type Feature = z.infer<typeof Feature>

export const Domain = z.object({ ...base, description: Markdown })

export const DomainCard = z.object({
  ...base,
  domain: Slug,
  level: z.number().int().min(1).max(10),
  type: z.enum(['ability', 'spell', 'grimoire']),
  recallCost: z.number().int().min(0),
  text: Markdown,
})

export const Class = z.object({
  ...base,
  description: Markdown,
  domains: z.tuple([Slug, Slug]),
  startingEvasion: z.number().int(),
  startingHitPoints: z.number().int(),
  classItems: z.string(),
  hopeFeature: Feature,
  classFeatures: z.array(Feature),
  subclasses: z.array(Slug),
  backgroundQuestions: z.array(z.string()),
  connections: z.array(z.string()),
  /** Extra rules a class carries, such as Martial Stances or the Ranger Companion. */
  sections: z.array(z.object({ title: z.string(), source: Source, body: Markdown })).optional(),
})

export const Subclass = z.object({
  ...base,
  class: Slug,
  description: Markdown,
  spellcastTrait: Trait.optional(),
  foundation: z.array(Feature),
  specialization: z.array(Feature),
  mastery: z.array(Feature),
})

export const Beastform = z.object({
  ...base,
  tier: Tier,
  examples: z.string(),
  traitBonus: z.object({ trait: Trait, bonus: z.number().int() }).optional(),
  evasionBonus: z.number().int().optional(),
  attack: z
    .object({ range: Range, trait: Trait, damage: z.string(), damageType: DamageType })
    .optional(),
  advantages: z.array(z.string()).optional(),
  features: z.array(Feature),
})

export const Ancestry = z.object({
  ...base,
  description: Markdown,
  features: z.array(Feature),
  /** Earthkin, Emberkin, Skykin and Tidekin are kinds of Elemental Kin. */
  variantOf: Slug.optional(),
})

export const Community = z.object({
  ...base,
  description: Markdown,
  adjectives: z.array(z.string()),
  features: z.array(Feature),
})

export const Transformation = z.object({
  ...base,
  description: Markdown,
  features: z.array(Feature),
  questions: z.array(z.string()),
})

const NamedFeature = Feature.pick({ name: true, text: true }).nullable()

export const Weapon = z.object({
  ...base,
  tier: Tier,
  slot: z.enum(['primary', 'secondary']),
  /** "spellcast" for the arcane-frame wheelchair, which uses your Spellcast trait. */
  trait: z.union([Trait, z.literal('spellcast')]),
  range: Range,
  damage: z.object({ dice: z.string(), type: DamageType }),
  burden: z.enum(['One-Handed', 'Two-Handed']),
  feature: NamedFeature,
  /** Combat wheelchair frame. */
  wheelchair: z.enum(['light', 'heavy', 'arcane']).optional(),
})

export const Armor = z.object({
  ...base,
  tier: Tier,
  thresholds: z.object({ major: z.number().int(), severe: z.number().int() }),
  baseScore: z.number().int(),
  feature: NamedFeature,
})

/** Loot: reusable items and consumables, each on a d60 table. */
export const Loot = z.object({
  ...base,
  roll: z.number().int().min(1).max(60),
  /** In the Daggerheart Core Set table, or the SRD's additional table. */
  coreSet: z.boolean(),
  text: Markdown,
})

const Thresholds = z.object({
  major: z.number().int().nullable(),
  severe: z.number().int().nullable(),
})

export const Adversary = z.object({
  ...base,
  tier: Tier,
  type: z.enum([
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
  ]),
  /** Horde: how many members one HP stands for. */
  hordeHp: z.number().int().optional(),
  description: z.string(),
  motives: z.string(),
  difficulty: z.union([z.number().int(), z.string()]),
  thresholds: Thresholds,
  hp: z.number().int().nullable(),
  stress: z.number().int().nullable(),
  attack: z.object({
    modifier: z.string(),
    name: z.string(),
    range: Range,
    damage: z.string(),
    damageType: DamageType,
    direct: z.boolean().optional(),
  }),
  experiences: z.array(z.string()).optional(),
  features: z.array(Feature),
})

export const Environment = z.object({
  ...base,
  tier: Tier,
  type: z.enum(['Event', 'Exploration', 'Social', 'Traversal']),
  description: z.string(),
  impulses: z.string(),
  difficulty: z.union([z.number().int(), z.string()]),
  potentialAdversaries: z.string(),
  features: z.array(Feature),
})

/** A rules section, in book order, its text as Markdown. */
export const Rule = z.object({
  ...base,
  chapter: z.string(),
  order: z.number().int(),
  body: Markdown,
})

/** Every collection, by the file it lives in. Add a collection here and in `data/`. */
export const COLLECTIONS = {
  rules: Rule,
  domains: Domain,
  'domain-cards': DomainCard,
  classes: Class,
  subclasses: Subclass,
  beastforms: Beastform,
  ancestries: Ancestry,
  communities: Community,
  transformations: Transformation,
  weapons: Weapon,
  armor: Armor,
  items: Loot,
  consumables: Loot,
  adversaries: Adversary,
  environments: Environment,
} as const

export type CollectionName = keyof typeof COLLECTIONS
export type Entity<C extends CollectionName> = z.infer<(typeof COLLECTIONS)[C]>
