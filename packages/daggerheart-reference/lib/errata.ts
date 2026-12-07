/**
 * Official errata, mapped to the SRD entries they correct (`data/errata.json`).
 *
 * Darrington Press publishes errata against the rulebooks, and a new SRD edition folds them in.
 * The errata PDFs are not Public Game Content (DPCGL §1.6), so this ledger never quotes them:
 * each entry names the entity, says in our own words what the correction is about, and records
 * whether the SRD the data comes from already carries it. Where it does not, the data follows the
 * SRD and the page says so.
 */
import { z } from 'zod'
import ledger from '../data/errata.json'
import { all } from './index'
import { COLLECTIONS, type CollectionName } from './schemas'

const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const ErrataSource = z.object({
  id: Slug,
  title: z.string(),
  /** The book the errata corrects. */
  corrects: z.string(),
  date: IsoDate,
  url: z.url(),
})
export type ErrataSource = z.infer<typeof ErrataSource>

export const ErrataEntry = z.object({
  /** An `ErrataSource` id. */
  errata: Slug,
  collection: z.enum(Object.keys(COLLECTIONS) as [CollectionName, ...CollectionName[]]),
  slug: Slug,
  /** `in-srd`: the SRD carries the correction. `not-in-srd`: it does not, and the data follows the SRD. */
  status: z.enum(['in-srd', 'not-in-srd']),
  /** What changed, in our words. Never the errata's text. */
  note: z.string().min(1),
})
export type ErrataEntry = z.infer<typeof ErrataEntry>

export const ErrataLedger = z.object({
  about: z.string(),
  sources: z.array(ErrataSource),
  entries: z.array(ErrataEntry),
})
export type ErrataLedger = z.infer<typeof ErrataLedger>

let parsed: ErrataLedger | undefined

/** The whole ledger, parsed once. Throws on bad data. */
export function errata(): ErrataLedger {
  parsed ??= ErrataLedger.parse(ledger)
  return parsed
}

/** The errata entries for one entity, newest errata first, each with its source. */
export function errataFor(collection: CollectionName, slug: string) {
  const { sources, entries } = errata()
  return entries
    .filter((e) => e.collection === collection && e.slug === slug)
    .map((entry) => ({ entry, source: sources.find((s) => s.id === entry.errata) as ErrataSource }))
    .sort((a, b) => b.source.date.localeCompare(a.source.date))
}

/** Entries whose errata source or entity does not exist, as `errata -> collection/slug`. */
export function brokenErrata(): string[] {
  const { sources, entries } = errata()
  const ids = new Set(sources.map((s) => s.id))
  const broken: string[] = []
  for (const e of entries) {
    if (!ids.has(e.errata)) broken.push(`${e.errata} (no such errata source)`)
    if (!all(e.collection).some((x) => x.slug === e.slug))
      broken.push(`${e.errata} -> ${e.collection}/${e.slug}`)
  }
  return broken
}
