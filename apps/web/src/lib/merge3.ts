import { mergeText } from './mergeText'

/**
 * Two devices edited the same saved thing: `mine` and `theirs` both started
 * from `base`. Each change is kept, field by field; where both changed the same
 * one, mine, the later edit, wins; notes keep both (`mergeText.ts`). A
 * list whose entries have a name of their own (party, encounters, homebrew, items) merges entry by entry, and an entry either
 * side removed stays removed. Any other list is one value.
 */
export function merge3<T>(base: T, mine: T, theirs: T): T {
  return three(base, mine, theirs) as T
}

type Fields = Record<string, unknown>

/** JSON.stringify leaves out an undefined field, as the saved copy does. */
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

const isFields = (x: unknown): x is Fields =>
  x !== null && typeof x === 'object' && !Array.isArray(x)

/** One value under a `kind` (`portrait`): its fields only mean something together. */
const isTagged = (x: unknown) => isFields(x) && 'kind' in x && !('id' in x)

/** What names an entry in its list: an item carried has only its name. */
function keyOf(e: unknown): string | null {
  if (!isFields(e)) return null
  const key = e.id ?? e.key ?? e.slug ?? ('qty' in e ? e.name : undefined)
  return typeof key === 'string' ? key : null
}

const isEntries = (x: unknown): x is Fields[] =>
  Array.isArray(x) && new Set(x.map(keyOf)).size === x.length && x.every(e => keyOf(e) !== null)

function three(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, theirs) || same(base, mine)) return theirs
  if (same(base, theirs)) return mine
  if (isEntries(mine) && isEntries(theirs))
    return entries(isEntries(base) ? base : [], mine, theirs)
  if (isTagged(mine) || isTagged(theirs)) return mine
  if (isFields(mine) && isFields(theirs)) return fields(isFields(base) ? base : {}, mine, theirs)
  if (typeof base === 'string' && typeof mine === 'string' && typeof theirs === 'string')
    return isLong(mine) || isLong(theirs) ? mergeText(base, mine, theirs) : mine
  return mine
}

/** Notes rather than a name: worth keeping both edits of. */
const isLong = (s: string) => s.length > 60 || s.includes('\n')

function fields(base: Fields, mine: Fields, theirs: Fields): Fields {
  const out: Fields = {}
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const value = three(base[key], mine[key], theirs[key])
    if (value !== undefined) out[key] = value
  }
  return out
}

function entries(base: Fields[], mine: Fields[], theirs: Fields[]): Fields[] {
  const byId = (list: Fields[]) => new Map(list.map(e => [keyOf(e), e] as const))
  const [b, m, t] = [byId(base), byId(mine), byId(theirs)]
  const ids = (list: Fields[]) => list.map(keyOf)
  // Their order stands, unless only this side moved entries; the other's new ones follow.
  const moved = !same(ids(base), ids(mine)) && same(ids(base), ids(theirs))
  const order = new Set(moved ? [...m.keys(), ...t.keys()] : [...t.keys(), ...m.keys()])
  const out: Fields[] = []
  for (const id of order) {
    if (b.has(id) && !(m.has(id) && t.has(id))) continue
    out.push(three(b.get(id), m.get(id) ?? t.get(id), t.get(id) ?? m.get(id)) as Fields)
  }
  return out
}
