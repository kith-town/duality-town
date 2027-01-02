/**
 * The reference pages' data and URLs, versioned the way the dataset API is.
 *
 * Pages read the same JSON files the API serves (`collectionFile` from
 * `daggerheart-reference/api`), so a page and `/api/v1/<srd>/<collection>.json` cannot disagree.
 * Every entity of the latest SRD lives at `/<collection>/<slug>/` (rules at `/rules/<slug>/`): what
 * the site links to and search engines list. `/<srd>/<collection>/<slug>/` keeps a link on one
 * edition's text: it names the short address as canonical while that edition is the latest, and
 * itself after.
 */
import {
  COLLECTIONS,
  type CollectionName,
  EDITION,
  type Entity,
  playtest
} from 'daggerheart-reference'
import { collectionFile } from 'daggerheart-reference/api'

/** The SRD versions with pages. The newest is also served unversioned. */
export const EDITIONS = [EDITION.version] as const
export const LATEST = EDITION.version

/**
 * The latest edition's own addresses (`/2.0/classes/bard/`), which name the short ones as
 * canonical: out of the sitemap (astro.config.ts), so search engines are told of each page once.
 */
export const LATEST_ALIASES = `/${LATEST}/*`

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

/**
 * The SRD's entries, then The Void's playtest ones, which the API doesn't serve. An address with an
 * edition in it (`/2.0/classes/`) is that SRD's alone.
 */
export const withPlaytest = <C extends CollectionName>(
  collection: C,
  edition?: string
): Entity<C>[] => (edition ? all(collection) : [...all(collection), ...playtest(collection)])

/** One entity by slug, playtest or not, or undefined. */
export function bySlug<C extends CollectionName>(collection: C, slug: string) {
  return withPlaytest(collection).find(e => e.slug === slug)
}

/** The URL of a reference page: a collection, an entity, or a rules section. */
export function ref(collection: CollectionName | 'rules', slug?: string) {
  return slug ? `/${collection}/${slug}/` : `/${collection}/`
}

const REF_ROOTS = new Set<string>([...Object.keys(COLLECTIONS), 'rules'])

/**
 * The canonical URL of a reference page: the short one. The latest edition's own address
 * (`/<latest>/classes/bard/`) names `/classes/bard/`; an older edition's page names itself. Pages
 * that are not reference pages get none.
 */
export function canonicalOf(path: string): string | undefined {
  const [first] = path.split('/').filter(Boolean)
  if (first === LATEST) return path.slice(LATEST.length + 1)
  if (first && (EDITIONS as readonly string[]).includes(first)) return path
  return first && REF_ROOTS.has(first) ? path : undefined
}
