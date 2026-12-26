/**
 * Export and import of what lives in this browser (characters, campaigns) as
 * JSON files, in the Kith Framework's backup format (`kithtown/worker/backup`). A
 * file is an envelope naming its kind, so a campaign file is not read as
 * characters; an import also takes a bare object or array of them.
 */
import { backupFileName, backupFormat, ImportError, parseBackupText } from 'kithtown/worker/backup'

export { ImportError }

export type BackupKind = 'characters' | 'campaigns'

export const FORMAT_VERSION = 1

/** A file as this site writes it: the kit's envelope, with each kind's list typed. */
export type Backup<T> = {
  format: `duality.town/${BackupKind}`
  version: typeof FORMAT_VERSION
  exportedAt: string
  /** The JSON Schema of one entry, where one is published. */
  schema?: string
} & Partial<Record<BackupKind, T[]>>

const format = backupFormat({
  site: 'duality.town',
  kinds: ['characters', 'campaigns'],
  version: FORMAT_VERSION
})

export function backupOf<T>(kind: BackupKind, items: T[], schema?: string): Backup<T> {
  return format.backupOf(kind, items, schema) as Backup<T>
}

/** The entries a parsed file holds for `kind`, or an ImportError saying why not. */
export function entriesOf(raw: unknown, kind: BackupKind): unknown[] {
  return format.entriesOf(raw, kind)
}

/** What an import took from a file, and how many of its entries could not be read. */
export type Imported<T> = { items: T[]; rejected: number }

/** Reads each entry a parsed file holds for `kind`; one that `read` answers null for is counted out. */
export function importEntries<T>(
  raw: unknown,
  kind: BackupKind,
  read: (entry: object) => T | null
): Imported<T> {
  const entries = entriesOf(raw, kind)
  const items = entries.flatMap(e => {
    const item = e && typeof e === 'object' ? read(e) : null
    return item ? [item] : []
  })
  if (items.length) return { items, rejected: entries.length - items.length }
  throw new ImportError(
    entries.length === 0
      ? `This file has no ${kind} in it.`
      : entries.length === 1
        ? `The ${kind.slice(0, -1)} in this file could not be read.`
        : `None of the ${entries.length} ${kind} in this file could be read.`
  )
}

export function parseJson(text: string): unknown {
  if (text.replace(/^\uFEFF/, '').startsWith('%PDF'))
    throw new ImportError(
      'This is a PDF. Import takes JSON backups; for a Demiplane sheet, use From Demiplane.'
    )
  return parseBackupText(text)
}

/** `aria-the-bold-2026-12-07.json`, dated on the player's own calendar. */
export function fileName(base: string): string {
  return backupFileName(base)
}

/** Hand the browser a JSON file to save. */
export function download(name: string, body: unknown): void {
  const blob = new Blob([`${JSON.stringify(body, null, 2)}\n`], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
