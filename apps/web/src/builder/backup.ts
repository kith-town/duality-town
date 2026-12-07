/**
 * Characters to and from JSON files (`lib/backup.ts`): a backup of one or
 * every character in this browser, checked against `characterSchema` on the
 * way back in.
 */
import { type Backup, backupOf, entriesOf, ImportError } from '../lib/backup'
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

export type Imported<T> = { items: T[]; rejected: number }

/**
 * The characters in a parsed file, each with a new id from `newId`: an import
 * never overwrites a character here, and an id the account once deleted stays
 * deleted (`server/characters.ts`), so a backup of it must come back as a new one.
 */
export function importCharacters(raw: unknown, newId: () => string): Imported<Character> {
  const entries = entriesOf(raw, 'characters')
  const items: Character[] = []
  for (const e of entries) {
    if (!e || typeof e !== 'object' || (e as Character).version !== 1) continue
    const parsed = characterSchema.safeParse(upgrade({ ...(e as Character), id: newId() }))
    if (parsed.success) items.push({ ...portable(parsed.data), updatedAt: Date.now() })
  }
  const rejected = entries.length - items.length
  if (!items.length)
    throw new ImportError(
      entries.length
        ? entries.length === 1
          ? 'The character in this file could not be read.'
          : `None of the ${entries.length} characters in this file could be read.`
        : 'This file has no characters in it.',
    )
  return { items, rejected }
}
