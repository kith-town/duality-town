/**
 * Import and Export all, beside a list's title (the Builder's roster, the
 * campaigns list). The list's own module turns the file into entries
 * (`builder/backup.ts`, `campaigns/backup.ts`); this reads the file and says
 * what happened.
 */
import { Button } from '@srdtown/ui/react/button'
import { useState } from 'react'
import { ImportError, pickFile } from '../lib/backup'
import { captureException } from '../lib/observability'

export default function BackupTools({
  noun,
  count,
  onExport,
  onImport,
  button = false,
}: {
  /** Plural, lower case: "characters". */
  noun: string
  count: number
  onExport: () => void
  /** Adds what the file holds and says what was added, or throws an ImportError. */
  onImport: (text: string) => string
  /** A full-size button among others (an empty list's), not a small one beside a title. */
  button?: boolean
}) {
  const [said, say] = useState<{ text: string; bad?: boolean } | null>(null)
  const pick = async () => {
    const text = await pickFile()
    if (text === null) return
    try {
      say({ text: onImport(text) })
    } catch (e) {
      if (!(e instanceof ImportError))
        captureException(e, undefined, { tags: { step: 'backup-import' } })
      say({
        text: e instanceof ImportError ? e.message : `This file could not be imported.`,
        bad: true,
      })
    }
  }
  return (
    <>
      <span className="backup-tools">
        <Button native>
          <button
            type="button"
            className={button ? 'btn ghost' : 'mini'}
            onClick={pick}
            title={`Add ${noun} from a JSON file`}
          >
            {button ? 'Import a file' : 'Import'}
          </button>
        </Button>
        {count > 0 && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              onClick={onExport}
              title={`Save every one of these ${noun} to a JSON file`}
            >
              Export all
            </button>
          </Button>
        )}
      </span>
      {said && (
        <span className={said.bad ? 'backup-said bad' : 'backup-said'} role="status">
          {said.text}
        </span>
      )}
    </>
  )
}
