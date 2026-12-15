/**
 * The dataset API's files, built from `data/` (spec: docs/architecture/dataset-api.md). The site
 * pre-renders each one at `/api/v1/<edition>/…` and its `latest` alias; this module decides their
 * contents so the tests can hold the contract without a build.
 *
 * The paths, hashes and file text are the kit's (`kithtown/api`); the shapes are this API's own.
 * Build-time only (it hashes with `node:crypto`): import it from `daggerheart-reference/api`,
 * never from the package barrel, so it stays out of client bundles.
 */
import { datasetPath, datasetUrls } from 'kithtown/api'
import { sha256HexSync } from 'kithtown/api/node'
import { z } from 'zod'
import type { Shape } from './apiContract'
import { EDITION, LICENSE } from './edition'
import { all } from './index'
import { COLLECTIONS, type CollectionName, type Entity } from './schemas'

/** The tree's major version, as the kit numbers it. */
export const VERSION = 1
/** How every file names it. */
export const API_VERSION = `v${VERSION}`
export const SITE = 'https://duality.town'

/** Path segments one edition is served under: its SRD version, and `latest` for the newest. */
export const EDITION_PATHS = [EDITION.version, 'latest'] as const
export type EditionPath = (typeof EDITION_PATHS)[number]

export const COLLECTION_NAMES = Object.keys(COLLECTIONS) as CollectionName[]

const base = (edition: EditionPath) => `${datasetPath(VERSION)}/${edition}`

/** Root-relative, as the manifest serves them. */
export const apiPaths = (edition: EditionPath, collection: CollectionName) => {
  const urls = datasetUrls('', VERSION, edition)
  return {
    data: urls.data(collection),
    schema: urls.schema(collection),
    entity: urls.item(collection, '{slug}'),
  }
}

/** What every file carries: which SRD it is, and the DPCGL §4.1 attribution. */
const header = () => ({
  apiVersion: API_VERSION,
  srd: { version: EDITION.version, book: EDITION.book, date: EDITION.date },
  license: LICENSE,
})

const hash = (value: unknown) => sha256HexSync(JSON.stringify(value))

/** `<collection>.json`: every entity of a collection in SRD order. */
export function collectionFile(collection: CollectionName) {
  const items = all(collection)
  return { ...header(), collection, count: items.length, items }
}

/** `<collection>/<slug>.json`: one entity. */
export function entityFile<C extends CollectionName>(collection: C, item: Entity<C>) {
  return { ...header(), collection, item }
}

/**
 * `<collection>.schema.json`: the JSON Schema of one item, generated from the zod schema the data
 * is validated with. `$id` is the URL it is served at.
 */
export function schemaFile(edition: EditionPath, collection: CollectionName) {
  const schema = z.toJSONSchema(COLLECTIONS[collection])
  return {
    ...schema,
    $id: datasetUrls(SITE, VERSION, edition).schema(collection),
    title: `${collection} (Daggerheart ${EDITION.book})`,
    description: `One entry of ${apiPaths(edition, collection).data} \`items\`. ${LICENSE.attribution}`,
  }
}

/**
 * `index.json`: the edition's manifest. Per collection its count, the sha256 of its items (so a
 * client can tell what changed without downloading it) and its URLs; the SRD file it came from.
 */
export function manifest(edition: EditionPath) {
  return {
    ...header(),
    srd: { ...EDITION },
    docs: `${SITE}/api/`,
    stability:
      'Within one API version and SRD version a change only adds: collections, optional fields, entities, corrected text. Fields are never removed, renamed or retyped and published slugs stay. A new SRD version is served at its own path beside this one.',
    collections: COLLECTION_NAMES.map((name) => ({
      name,
      count: all(name).length,
      sha256: hash(all(name)),
      ...apiPaths(edition, name),
    })),
  }
}

/** `/api/v1/index.json`: the editions served, newest first. */
export function editionsIndex() {
  return {
    apiVersion: API_VERSION,
    latest: EDITION.version,
    editions: [
      {
        version: EDITION.version,
        book: EDITION.book,
        date: EDITION.date,
        manifest: `${base(EDITION.version)}/index.json`,
      },
    ],
    license: LICENSE,
  }
}

/**
 * The shape v1 promises, per collection: every property with its JSON type, and which are
 * required. `tools/baselines/api-v1-contract.json` holds the published one; a test fails when a
 * property disappears, changes type, or a new one is required.
 */
export function contract(): Record<string, Shape> {
  const shape = (s: Record<string, unknown>): Shape => {
    const props = (s.properties ?? {}) as Record<string, Record<string, unknown>>
    return {
      required: ((s.required as string[]) ?? []).slice().sort(),
      properties: Object.fromEntries(
        Object.keys(props)
          .sort()
          .map((k) => {
            const p = props[k] as Record<string, unknown>
            const type = p.type ?? (p.enum ? 'enum' : p.anyOf ? 'anyOf' : 'unknown')
            return [k, type === 'object' ? shape(p) : type]
          }),
      ),
    }
  }
  return Object.fromEntries(
    COLLECTION_NAMES.map((c) => [
      c,
      shape(z.toJSONSchema(COLLECTIONS[c]) as Record<string, unknown>),
    ]),
  )
}
