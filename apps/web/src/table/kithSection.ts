/**
 * Which live tables' pages showed a Kith.town section when this browser last
 * read them, so a page holds the section's place only where one is coming.
 * Kept by table id, and by campaign id for the GM's pages; it goes at sign-out.
 */
import type { TableInfo } from './tables'

const KEY = 'duality.campaigns.kithSections'

function read(): Record<string, boolean> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return kept !== null && typeof kept === 'object' ? (kept as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}
function write(kept: Record<string, boolean>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    // Not kept: the page only settles once more.
  }
}

const idsOf = (t: Pick<TableInfo, 'id' | 'campaignId'>) =>
  t.campaignId ? [t.id, t.campaignId] : [t.id]

/** Whether `id`'s page had the section: undefined when it was never read here. */
export const hadSection = (id: string): boolean | undefined => read()[id]

/** What a table's own read said: its section is there, or it was hidden or taken off Kith.town. */
export function sawSection(t: Pick<TableInfo, 'id' | 'campaignId'>, shown: boolean): void {
  const kept = read()
  if (idsOf(t).every(id => kept[id] === shown)) return
  write({ ...kept, ...Object.fromEntries(idsOf(t).map(id => [id, shown])) })
}

/** Tables as listed: one on Kith.town has a section until its own read says not. `all`: no others are left. */
export function keepSections(tables: TableInfo[], all = false): void {
  const was = read()
  const kept = all ? {} : { ...was }
  for (const t of tables)
    for (const id of idsOf(t)) {
      if (t.kithCampaignId === undefined) delete kept[id]
      else kept[id] = was[id] ?? true
    }
  write(kept)
}

const FOLDED = 'duality.campaigns.kithFolded'

function readFolded(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(FOLDED) ?? '[]')
    return Array.isArray(kept) ? kept.filter(id => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Whether this reader folded `id`'s section to its one line on this device: a table's, or the GM's campaign's. */
export const isFolded = (id: string): boolean => readFolded().includes(id)

export function keepFolded(t: Pick<TableInfo, 'id' | 'campaignId'>, folded: boolean): void {
  const ids = idsOf(t)
  const others = readFolded().filter(x => !ids.includes(x))
  try {
    localStorage.setItem(FOLDED, JSON.stringify(folded ? [...others, ...ids] : others))
  } catch {
    // Not kept: it opens again on the next visit.
  }
}

export function forgetSections(): void {
  try {
    localStorage.removeItem(FOLDED)
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept either.
  }
}
