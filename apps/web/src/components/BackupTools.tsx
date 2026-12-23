/**
 * Import and Export all, beside a list's title (the Builder's characters, the
 * campaigns list): the kit's `st-backup-tools`, holding this site's own
 * buttons. The list's own module turns the file into entries
 * (`builder/backup.ts`, `campaigns/backup.ts`); the kit reads the file and
 * says what happened.
 */

import { BackupTools as KitBackupTools } from 'kithtown/ui/react/backup-tools'
import { Button } from 'kithtown/ui/react/button'
import { captureException } from '../lib/observability'

export default function BackupTools({
  noun,
  count,
  onExport,
  onImport,
  button = false
}: {
  /** Plural, lower case: "characters". */
  noun: string
  count: number
  onExport: () => void
  /** Adds what the file holds and says what was added, or throws an ImportError. */
  onImport: (text: string) => string | Promise<string>
  /** A full-size button among others (an empty list's), not a quiet word beside a title. */
  button?: boolean
}) {
  return (
    <KitBackupTools
      className="backup-tools"
      noun={noun}
      count={count}
      large={button}
      importer={onImport}
      onStExport={onExport}
      onStImportError={event =>
        captureException(event.detail.error, undefined, { tags: { step: 'backup-import' } })
      }
    >
      <Button native slot="import">
        <button
          type="button"
          className={button ? 'btn ghost' : 'lnk'}
          title={`Add ${noun} from a JSON file`}
        >
          {button ? 'Import a file' : 'Import'}
        </button>
      </Button>
      <Button native size="sm" slot="export">
        <button
          type="button"
          className="lnk"
          title={`Save every one of these ${noun} to a JSON file`}
        >
          Export all
        </button>
      </Button>
    </KitBackupTools>
  )
}
