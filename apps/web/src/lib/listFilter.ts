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
    if (!tokens.some((t) => t.startsWith(`${key}:`) && values.has(t.slice(key.length + 1)))) {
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
