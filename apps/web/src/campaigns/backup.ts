/**
 * Campaigns to and from JSON files (`lib/backup.ts`). A campaign's party links
 * characters by id; an import keeps a link only to a character in this browser,
 * and otherwise keeps the member by name and level.
 */
import { type Backup, backupOf, type Imported, importEntries } from '../lib/backup'
import { type Campaign, upgrade } from './campaign'

export const exportCampaigns = (list: Campaign[]): Backup<Campaign> => backupOf('campaigns', list)

const LISTS = ['party', 'countdowns', 'encounters', 'npcs', 'sessions'] as const

/** The campaigns in a parsed file, each with a new id from `newId`, so none overwrites one here. */
export function importCampaigns(
  raw: unknown,
  newId: () => string,
  characterIds: ReadonlySet<string>
): Imported<Campaign> {
  return importEntries(raw, 'campaigns', e => {
    const c = upgrade({ ...(e as Campaign), id: newId() })
    if (c.version !== 1 || typeof c.name !== 'string') return null
    if (!LISTS.every(k => Array.isArray(c[k]))) return null
    const party = c.party.map(m =>
      m.characterId && !characterIds.has(m.characterId) ? { ...m, characterId: null } : m
    )
    return { ...c, party, updatedAt: Date.now() }
  })
}
