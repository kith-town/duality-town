/**
 * Every SRD edition the site knows: the superseded ones frozen in `data/editions/` and the
 * current one in `data/`. Each edition's data is read the same way, so two editions can be
 * compared (`diff.ts`) without either being special.
 */
import { z } from 'zod'
import { EDITION, type Edition } from './edition'
import { all } from './index'
import { COLLECTIONS, type CollectionName, type Entity } from './schemas'
import { SNAPSHOTS } from './snapshots'

export const COLLECTION_KEYS = Object.keys(COLLECTIONS) as CollectionName[]

/** A frozen edition: its `EDITION` record and each collection's items as they were. */
export const Snapshot = z.object({
  edition: z.object({
    version: z.string(),
    book: z.string(),
    date: z.string(),
    pdf: z.object({ url: z.string(), sha256: z.string() }),
    errata: z.array(z.object({ title: z.string(), url: z.string() })),
  }),
  collections: z.record(z.string(), z.array(z.unknown())),
})
export type Snapshot = z.infer<typeof Snapshot>

/** One edition's data: read a collection by name. */
export interface EditionData {
  edition: Edition
  current: boolean
  all<C extends CollectionName>(collection: C): Entity<C>[]
}

/** A frozen edition's reader. Collections it lacks (added later) read as empty. */
export function fromSnapshot(raw: unknown): EditionData {
  const snap = Snapshot.parse(raw)
  return {
    edition: snap.edition,
    current: false,
    all: <C extends CollectionName>(c: C) => (snap.collections[c] ?? []) as Entity<C>[],
  }
}

const CURRENT: EditionData = { edition: EDITION, current: true, all }

/** Every edition, oldest first; the last is the current one. */
export function editions(): EditionData[] {
  const past = SNAPSHOTS.map(fromSnapshot).filter((e) => e.edition.version !== EDITION.version)
  past.sort((a, b) => a.edition.date.localeCompare(b.edition.date))
  return [...past, CURRENT]
}

/** Each edition beside the one before it, oldest pair first. */
export function editionPairs(list: EditionData[] = editions()) {
  return list.slice(1).map((after, i) => ({ before: list[i] as EditionData, after }))
}

/** What `edition:snapshot` writes for the current data. */
export function snapshotOfCurrent(): Snapshot {
  return {
    edition: EDITION,
    collections: Object.fromEntries(COLLECTION_KEYS.map((c) => [c, all(c)])),
  }
}
