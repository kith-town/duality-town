/**
 * Official errata, mapped to the SRD entries they correct (`data/errata.json`).
 *
 * Darrington Press publishes errata against the rulebooks, and a new SRD edition folds them in.
 * The errata PDFs are not Public Game Content (DPCGL §1.6), so this ledger never quotes them:
 * each entry names the entity and records whether the SRD the data comes from already carries the
 * correction. Where it does not, the data follows the SRD and the page says so.
 */
import { brokenErrata as kitBrokenErrata, errataFor as kitErrataFor } from 'kithtown'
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
  url: z.url()
})
export type ErrataSource = z.infer<typeof ErrataSource>

export const ErrataEntry = z.object({
  /** An `ErrataSource` id. */
  errata: Slug,
  collection: z.enum(Object.keys(COLLECTIONS) as [CollectionName, ...CollectionName[]]),
  slug: Slug,
  /** `in-srd`: the SRD carries the correction. `not-in-srd`: it does not, and the data follows the SRD. */
  status: z.enum(['in-srd', 'not-in-srd'])
})
export type ErrataEntry = z.infer<typeof ErrataEntry>

export const ErrataLedger = z.object({
  about: z.string(),
  sources: z.array(ErrataSource),
  entries: z.array(ErrataEntry)
})
export type ErrataLedger = z.infer<typeof ErrataLedger>

/** The kit's ledger has a note on every entry; ours has none, and its lookups never read it. */
type KitLedger = Parameters<typeof kitErrataFor>[0]
const forKit = () => errata() as unknown as KitLedger

let parsed: ErrataLedger | undefined

/** The whole ledger, parsed once. Throws on bad data. */
export function errata(): ErrataLedger {
  parsed ??= ErrataLedger.parse(ledger)
  return parsed
}

/** The errata entries for one entity, newest errata first, each with its source. */
export function errataFor(collection: CollectionName, slug: string) {
  return kitErrataFor(forKit(), collection, slug) as unknown as {
    entry: ErrataEntry
    source: ErrataSource
  }[]
}

/** Entries whose errata source or entity does not exist, as `errata -> collection/slug`. */
export function brokenErrata(): string[] {
  return kitBrokenErrata(forKit(), (collection, slug) =>
    all(collection as CollectionName).some(x => x.slug === slug)
  )
}
