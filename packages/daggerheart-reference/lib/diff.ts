/**
 * What changed between two SRD editions, entity by entity and field by field. Pure: it takes
 * each edition's collections and returns the differences, so the edition diff page and its tests
 * read the same result.
 *
 * Entities are matched by slug (a published slug stays, dataset-api.md §5). `source` is left out
 * of the comparison, since every entity's book changes with the edition and page numbers move
 * when anything before them does; the page shows the new page beside each change instead.
 */
import type { EditionData } from './editions'
import { COLLECTIONS, type CollectionName } from './schemas'

type Item = { slug: string; name: string } & Record<string, unknown>

/** One leaf that differs: `path` reads like `features[Rampage].text`. */
export interface FieldChange {
  path: string
  before?: string
  after?: string
}

export interface EntityRef {
  slug: string
  name: string
}

export interface EntityChange extends EntityRef {
  fields: FieldChange[]
}

export interface CollectionDiff {
  collection: CollectionName
  added: EntityRef[]
  removed: EntityRef[]
  changed: EntityChange[]
}

const IGNORED = new Set(['source'])

/** Leaves of an entity as `path -> text`. Named lists key by name, so a reorder is not a change. */
export function flatten(value: unknown, path = '', out = new Map<string, string>()) {
  if (value === undefined || value === null) return out
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== 'object' || v === null)) {
      out.set(path, value.join(', '))
      return out
    }
    const names = value.map((v) => (v && typeof v === 'object' ? (v as Item).name : undefined))
    const keyed = names.every((n) => typeof n === 'string') && new Set(names).size === names.length
    value.forEach((v, i) => {
      flatten(v, `${path}[${keyed ? names[i] : i}]`, out)
    })
    return out
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (!path && IGNORED.has(k)) continue
      flatten(v, path ? `${path}.${k}` : k, out)
    }
    return out
  }
  out.set(path, String(value))
  return out
}

/** Every leaf that differs between two versions of one entity, in the newer one's order. */
export function diffEntity(before: unknown, after: unknown): FieldChange[] {
  const a = flatten(before)
  const b = flatten(after)
  const changes: FieldChange[] = []
  for (const [path, value] of b) {
    if (!a.has(path)) changes.push({ path, after: value })
    else if (a.get(path) !== value) changes.push({ path, before: a.get(path), after: value })
  }
  for (const [path, value] of a) if (!b.has(path)) changes.push({ path, before: value })
  return changes
}

const ref = (e: Item): EntityRef => ({ slug: e.slug, name: e.name })

/** One collection's differences: entities added, removed, and changed (with their fields). */
export function diffCollection(
  collection: CollectionName,
  before: readonly unknown[],
  after: readonly unknown[],
): CollectionDiff {
  const old = new Map((before as Item[]).map((e) => [e.slug, e]))
  const now = new Map((after as Item[]).map((e) => [e.slug, e]))
  const added: EntityRef[] = []
  const changed: EntityChange[] = []
  for (const [slug, e] of now) {
    const prev = old.get(slug)
    if (!prev) {
      added.push(ref(e))
      continue
    }
    const fields = diffEntity(prev, e)
    if (fields.length) changed.push({ ...ref(e), fields })
  }
  const removed = [...old.values()].filter((e) => !now.has(e.slug)).map(ref)
  return { collection, added, removed, changed }
}

/** Every collection that differs between two editions, in the dataset's collection order. */
export function diffEditions(before: EditionData, after: EditionData): CollectionDiff[] {
  return (Object.keys(COLLECTIONS) as CollectionName[])
    .map((c) => diffCollection(c, before.all(c), after.all(c)))
    .filter((d) => d.added.length || d.removed.length || d.changed.length)
}

export type WordOp = { op: '=' | '-' | '+'; text: string }

/**
 * A word-level diff of two texts (longest common subsequence over words, each with the space
 * after it), merged into runs. Rules text is short, so the quadratic table stays small.
 */
export function wordDiff(before: string, after: string): WordOp[] {
  const words = (t: string) => t.match(/\S+\s*|\s+/g) ?? []
  const a = words(before)
  const b = words(after)
  const n = a.length
  const m = b.length
  // lcs(i, j): the longest common run of a[i..] and b[j..], in one flat table.
  const table = new Uint32Array((n + 1) * (m + 1))
  const lcs = (i: number, j: number) => table[i * (m + 1) + j] as number
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * (m + 1) + j] =
        a[i] === b[j] ? lcs(i + 1, j + 1) + 1 : Math.max(lcs(i + 1, j), lcs(i, j + 1))
  const ops: WordOp[] = []
  const push = (op: WordOp['op'], text: string) => {
    const last = ops[ops.length - 1]
    if (last && last.op === op) last.text += text
    else ops.push({ op, text })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push('=', a[i] as string)
      i++
      j++
    } else if (lcs(i + 1, j) >= lcs(i, j + 1)) push('-', a[i++] as string)
    else push('+', b[j++] as string)
  }
  while (i < n) push('-', a[i++] as string)
  while (j < m) push('+', b[j++] as string)
  return ops
}
