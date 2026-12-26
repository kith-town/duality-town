/**
 * Which campaigns have Kith.town's section, as this browser last read them, so a GM's page can keep
 * room for what its live table adds. Kept by table id, and by campaign id for the GM's pages; it
 * goes at sign-out.
 */
import type { TableInfo } from './protocol'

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

/** Whether `id`'s page had the section when it was last read here. */
export const hadSection = (id: string): boolean => id in read()

/** A table's own read had its section. */
export function sawSection(t: Pick<TableInfo, 'id' | 'campaignId'>): void {
  const kept = read()
  if (idsOf(t).every(id => id in kept)) return
  write({ ...kept, ...Object.fromEntries(idsOf(t).map(id => [id, true])) })
}

/** Tables as listed: one on Kith.town has a section. `all`: no others are left. */
export function keepSections(tables: TableInfo[], all = false): void {
  const kept = all ? {} : read()
  for (const t of tables)
    for (const id of idsOf(t)) {
      if (t.kithCampaignId === undefined) delete kept[id]
      else kept[id] = true
    }
  write(kept)
}

export function forgetSections(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept either.
  }
}
