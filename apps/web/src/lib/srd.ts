/**
 * The reference pages' data and URLs, versioned the way the dataset API is.
 *
 * Pages read the same JSON files the API serves (`collectionFile` from
 * `daggerheart-reference/api`), so a page and `/api/v1/<srd>/<collection>.json` cannot disagree.
 * Every entity lives at `/<srd>/<collection>/<slug>/` (rules at `/<srd>/rules/<slug>/`);
 * the unversioned `/<collection>/<slug>/` renders the latest SRD and names the versioned page as
 * canonical, as `/api/v1/latest/` does for the API.
 */
import { COLLECTIONS, type CollectionName, EDITION, type Entity } from 'daggerheart-reference'
import { collectionFile } from 'daggerheart-reference/api'

/** The SRD versions with pages. The newest is also served unversioned. */
export const EDITIONS = [EDITION.version] as const
export const LATEST = EDITION.version

/** The `[...edition]` route segment of every reference page: each SRD version, and none (the latest). */
export const EDITION_SEGMENTS = [undefined, ...EDITIONS] as const

const files = new Map<CollectionName, unknown[]>()

/** Every entity of a collection, from the collection's API file. */
export function all<C extends CollectionName>(collection: C): Entity<C>[] {
  let items = files.get(collection)
  if (!items) {
    items = collectionFile(collection).items
    files.set(collection, items)
  }
  return items as Entity<C>[]
}

/** One entity by slug, or undefined. */
export function bySlug<C extends CollectionName>(collection: C, slug: string) {
  return all(collection).find((e) => e.slug === slug)
}

/** The versioned URL of a reference page: a collection, an entity, or a rules section. */
export function ref(collection: CollectionName | 'rules', slug?: string, srd: string = LATEST) {
  return slug ? `/${srd}/${collection}/${slug}/` : `/${srd}/${collection}/`
}

const REF_ROOTS = new Set<string>([...Object.keys(COLLECTIONS), 'rules'])

/**
 * The canonical URL of a reference page: the versioned one. An unversioned alias
 * (`/classes/bard/`) names `/<latest>/classes/bard/`; pages that are not reference pages get none.
 */
export function canonicalOf(path: string): string | undefined {
  const [first] = path.split('/').filter(Boolean)
  if (first && (EDITIONS as readonly string[]).includes(first)) return path
  return first && REF_ROOTS.has(first) ? `/${LATEST}${path}` : undefined
}
