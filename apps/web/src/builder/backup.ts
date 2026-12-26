/**
 * Characters to and from JSON files (`lib/backup.ts`): a backup of one or
 * every character in this browser, checked against `characterSchema` on the
 * way back in.
 */
import { type Backup, backupOf, type Imported, importEntries } from '../lib/backup'
import { type Character, upgrade } from './character'
import { CHARACTER_SCHEMA_URL, characterSchema } from './schema'

/**
 * A picture kept only in this browser is not in the file, so the file does not
 * claim one. An uploaded picture keeps its key: it shows again in the same account.
 */
const portable = (c: Character): Character =>
  c.portrait?.kind === 'local' ? { ...c, portrait: null } : c

export const exportCharacters = (list: Character[]): Backup<Character> =>
  backupOf('characters', list.map(portable), CHARACTER_SCHEMA_URL)

/**
 * The characters in a parsed file, each with a new id from `newId`: an import
 * never overwrites a character here, and an id the account once deleted stays
 * deleted (`server/characters.ts`), so a backup of it must come back as a new one.
 */
export function importCharacters(raw: unknown, newId: () => string): Imported<Character> {
  return importEntries(raw, 'characters', e => {
    if ((e as Character).version !== 1) return null
    const parsed = characterSchema.safeParse(upgrade({ ...(e as Character), id: newId() }))
    return parsed.success ? { ...portable(parsed.data), updatedAt: Date.now() } : null
  })
}
