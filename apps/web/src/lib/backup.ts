/**
 * Export and import of what lives in this browser (characters, campaigns) as
 * JSON files. A file is an envelope naming its kind, so a campaign file is not
 * read as characters; an import also takes a bare object or array of them.
 */
export type BackupKind = 'characters' | 'campaigns'

export const FORMAT_VERSION = 1

export type Backup<T> = {
  format: `duality.town/${BackupKind}`
  version: typeof FORMAT_VERSION
  exportedAt: string
  /** The JSON Schema of one entry, where one is published. */
  schema?: string
} & Partial<Record<BackupKind, T[]>>

export function backupOf<T>(kind: BackupKind, items: T[], schema?: string): Backup<T> {
  return {
    format: `duality.town/${kind}`,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    ...(schema ? { schema } : {}),
    [kind]: items,
  }
}

/** Thrown with a message fit to show the person importing. */
export class ImportError extends Error {}

/** The entries a parsed file holds for `kind`, or an ImportError saying why not. */
export function entriesOf(raw: unknown, kind: BackupKind): unknown[] {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== 'object') throw new ImportError('This file holds no JSON object.')
  const o = raw as Record<string, unknown>
  if (typeof o.format === 'string') {
    if (o.format !== `duality.town/${kind}`)
      throw new ImportError(`This is a ${o.format.replace('duality.town/', '')} file, not ${kind}.`)
    if (typeof o.version === 'number' && o.version > FORMAT_VERSION)
      throw new ImportError(
        'This file comes from a newer version of the site. Reload and try again.',
      )
    if (!Array.isArray(o[kind])) throw new ImportError(`This file lists no ${kind}.`)
    return o[kind] as unknown[]
  }
  return [raw]
}

export function parseJson(text: string): unknown {
  if (text.startsWith('%PDF'))
    throw new ImportError(
      'This is a PDF. Import takes JSON backups; for a Demiplane sheet, use From Demiplane.',
    )
  try {
    return JSON.parse(text)
  } catch {
    throw new ImportError('This file is not JSON.')
  }
}

/** `aria-the-bold-2026-12-07.json`. */
export function fileName(base: string): string {
  const stem =
    base
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'export'
  return `${stem}-${new Date().toISOString().slice(0, 10)}.json`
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
