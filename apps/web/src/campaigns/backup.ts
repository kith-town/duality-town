/**
 * Campaigns to and from JSON files (`lib/backup.ts`). A campaign's party links
 * characters by id; an import keeps a link only to a character in this browser,
 * and otherwise keeps the member by name and level.
 */
import { type Backup, backupOf, entriesOf, ImportError } from '../lib/backup'
import { type Campaign, upgrade } from './campaign'

export const exportCampaigns = (list: Campaign[]): Backup<Campaign> => backupOf('campaigns', list)

const LISTS = ['party', 'countdowns', 'encounters', 'npcs', 'sessions'] as const

/** The campaigns in a parsed file, each with a new id from `newId`, so none overwrites one here. */
export function importCampaigns(
  raw: unknown,
  newId: () => string,
  characterIds: ReadonlySet<string>,
): { items: Campaign[]; rejected: number } {
  const entries = entriesOf(raw, 'campaigns')
  const items: Campaign[] = []
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue
    const c = upgrade({ ...(e as Campaign), id: newId() })
    if (c.version !== 1 || typeof c.name !== 'string') continue
    if (!LISTS.every((k) => Array.isArray(c[k]))) continue
    const party = c.party.map((m) =>
      m.characterId && !characterIds.has(m.characterId) ? { ...m, characterId: null } : m,
    )
    items.push({ ...c, party, updatedAt: Date.now() })
  }
  const rejected = entries.length - items.length
  if (!items.length)
    throw new ImportError(
      entries.length
        ? entries.length === 1
          ? 'The campaign in this file could not be read.'
          : `None of the ${entries.length} campaigns in this file could be read.`
        : 'This file has no campaigns in it.',
    )
  return { items, rejected }
}
