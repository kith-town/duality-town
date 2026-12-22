/**
 * The browser half of the reference lists' tools: what the page script needs, with no
 * SRD data imported, so the list pages ship no dataset. `listTools` builds the rest.
 */

/** One chip group: rows match a group when they carry any of its pressed values. */
export type Facet = { key: string; label: string; values: { value: string; label: string }[] }

/** A row's filter tokens, `key:value`, space-separated in its `data-f`. */
export type Tokens = string[]

/** Pressed chips by group key. */
export type Active = Map<string, Set<string>>

/** A row shows when, for every group with a chip pressed, it carries one of those values. */
export function matches(tokens: Tokens, active: Active): boolean {
  for (const [key, values] of active) {
    if (values.size === 0) continue
    if (!tokens.some(t => t.startsWith(`${key}:`) && values.has(t.slice(key.length + 1)))) {
      return false
    }
  }
  return true
}

/** At most this many entries side by side: more no longer fits a laptop screen. */
export const COMPARE_MAX = 4

/**
 * Compare data: one label per row of the comparison, and each entry's cells in that
 * order. Cells are plain text; a newline starts a new line in the cell.
 */
export type CompareTable = {
  rows: string[]
  items: Record<string, { name: string; href: string; cells: string[] }>
}

/** A list's filter, as its address keeps it: `?q=bow&tier=2&tier=3`. */
export type FilterState = { q: string; active: Active }

/** Read a filter from an address. Only the page's own chips count: anything else is ignored. */
export function readFilter(search: string, chips: ReadonlyMap<string, Set<string>>): FilterState {
  const params = new URLSearchParams(search)
  const active: Active = new Map()
  for (const [key, values] of chips) {
    const on = params.getAll(key).filter(v => values.has(v))
    if (on.length) active.set(key, new Set(on))
  }
  return { q: params.get('q') ?? '', active }
}

/** The address's query with this filter in it, and whatever else it held (`view`) kept. */
export function writeFilter(search: string, keys: Iterable<string>, state: FilterState): string {
  const params = new URLSearchParams(search)
  params.delete('q')
  for (const key of keys) params.delete(key)
  if (state.q.trim()) params.set('q', state.q.trim())
  for (const [key, values] of state.active) for (const v of values) params.append(key, v)
  const out = params.toString()
  return out && `?${out}`
}

/** Text as the filter compares it: one case, straight apostrophes, single spaces. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** Whether a row's text holds what was typed, its words together ("long bow" is Longbow too). */
export function holds(text: string, name: string, query: string): boolean {
  const q = plain(query)
  return !q || text.includes(q) || plain(name).replaceAll(' ', '').includes(q.replaceAll(' ', ''))
}

/** Where the last filter of a list is kept for the visit, so its breadcrumb goes back to it. */
export const filterKey = (path: string) =>
  `duality.filter.${path.split('/').filter(Boolean).at(-1)}`
