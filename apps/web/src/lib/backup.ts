/**
 * Export and import of what lives in this browser (characters, campaigns) as
 * JSON files, in the SrdTown kit's backup format (`@srdtown/worker/backup`). A
 * file is an envelope naming its kind, so a campaign file is not read as
 * characters; an import also takes a bare object or array of them.
 */
import { backupFileName, backupFormat, ImportError, parseBackupText } from '@srdtown/worker/backup'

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
  version: FORMAT_VERSION,
})

export function backupOf<T>(kind: BackupKind, items: T[], schema?: string): Backup<T> {
  return format.backupOf(kind, items, schema) as Backup<T>
}

/** The entries a parsed file holds for `kind`, or an ImportError saying why not. */
export function entriesOf(raw: unknown, kind: BackupKind): unknown[] {
  return format.entriesOf(raw, kind)
}

export function parseJson(text: string): unknown {
  if (text.replace(/^\uFEFF/, '').startsWith('%PDF'))
    throw new ImportError(
      'This is a PDF. Import takes JSON backups; for a Demiplane sheet, use From Demiplane.',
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

/** Ask for a JSON file and read it. Resolves to null when the person cancels. */
export function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      file.text().then(resolve, () => resolve(null))
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}
