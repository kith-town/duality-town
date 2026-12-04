/**
 * The shape of every SRD entity. One schema per collection in `data/`; the
 * collection name is the file name and the URL segment (`/classes/bard/`).
 *
 * Every entity carries `source` (which SRD edition and page it came from) so a
 * reader can check the site against the book, and `slug`, the only id links use.
 */
import { z } from 'zod'

export const Source = z.object({
  /** e.g. "SRD 2.0" */
  book: z.string(),
  page: z.number().int().positive(),
})

const base = {
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().min(1),
  source: Source,
}

/** A named rules feature: a class feature, ancestry feature, adversary feature. */
export const Feature = z.object({
  name: z.string(),
  /** "passive", "action", "reaction", "fear" and so on, as the SRD tags it. */
  kind: z.string().optional(),
  text: z.string(),
})

export const Domain = z.object({ ...base, description: z.string() })

export const DomainCard = z.object({
  ...base,
  domain: z.string(),
  level: z.number().int().min(1).max(10),
  type: z.enum(['ability', 'spell', 'grimoire']),
  recallCost: z.number().int().min(0),
  text: z.string(),
})

export const Class = z.object({
  ...base,
  domains: z.tuple([z.string(), z.string()]),
  startingEvasion: z.number().int(),
  startingHitPoints: z.number().int(),
  hopeFeature: Feature,
  classFeatures: z.array(Feature),
  subclasses: z.array(z.string()),
})

export const Subclass = z.object({
  ...base,
  class: z.string(),
  spellcastTrait: z.string().optional(),
  foundation: z.array(Feature),
  specialization: z.array(Feature),
  mastery: z.array(Feature),
})

export const Ancestry = z.object({ ...base, description: z.string(), features: z.array(Feature) })
export const Community = z.object({ ...base, description: z.string(), features: z.array(Feature) })

export const Adversary = z.object({
  ...base,
  tier: z.number().int().min(1).max(4),
  type: z.string(),
  description: z.string(),
  difficulty: z.number().int(),
  thresholds: z.object({ major: z.number().int().nullable(), severe: z.number().int().nullable() }),
  hp: z.number().int(),
  stress: z.number().int(),
  features: z.array(Feature),
})

export const Environment = z.object({
  ...base,
  tier: z.number().int().min(1).max(4),
  type: z.string(),
  description: z.string(),
  difficulty: z.number().int(),
  features: z.array(Feature),
})

/** Every collection, by the file it lives in. Add a collection here and in `data/`. */
export const COLLECTIONS = {
  domains: Domain,
  'domain-cards': DomainCard,
  classes: Class,
  subclasses: Subclass,
  ancestries: Ancestry,
  communities: Community,
  adversaries: Adversary,
  environments: Environment,
} as const

export type CollectionName = keyof typeof COLLECTIONS
export type Entity<C extends CollectionName> = z.infer<(typeof COLLECTIONS)[C]>
