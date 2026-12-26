/**
 * "From Demiplane" on the roster: the player picks the PDF Demiplane's
 * "Export to PDF" wrote, the browser reads its form fields, and the character
 * is added with a list of what did not come across. The file is not uploaded.
 */

import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { newId } from '../lib/newId'
import { captureException } from '../lib/observability'
import { callName, levelLine } from './callName'
import { type Character, derive } from './character'
import { DemiplaneError, type DemiplaneImport, fromDemiplane } from './demiplane'
import { addCharacter, href } from './store'

function pickPdf(): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/pdf,.pdf'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export type DemiplaneSaidState = { done: DemiplaneImport } | { error: string } | { busy: true }
type Said = DemiplaneSaidState

export function DemiplaneButton({
  onSaid,
  way
}: {
  onSaid: (said: Said | null) => void
  /** What a whole row to press says, in place of a button among others. */
  way?: ReactNode
}) {
  const pick = async () => {
    const file = await pickPdf()
    if (!file) return
    onSaid({ busy: true })
    try {
      const { readPdfFields } = await import('./demiplane-pdf')
      const fields = await readPdfFields(await file.arrayBuffer())
      const done = fromDemiplane(fields, newId())
      addCharacter(done.character)
      onSaid({ done })
    } catch (e) {
      // A refusal we wrote is the player's to fix; anything else is ours. The
      // file and its fields are never sent, only the error.
      if (!(e instanceof DemiplaneError))
        captureException(e, undefined, { tags: { step: 'demiplane-import' } })
      onSaid({
        error:
          e instanceof DemiplaneError
            ? e.message
            : 'This file could not be read as a PDF. Export it from Demiplane again and retry.'
      })
    }
  }
  return (
    <Button native variant="quiet">
      <button
        type="button"
        className={way ? 'way' : 'btn ghost'}
        onClick={pick}
        title="Add a character from the PDF Demiplane exports"
      >
        {way ?? 'From Demiplane'}
      </button>
    </Button>
  )
}

export function DemiplaneSaid({ said, onClose }: { said: Said; onClose: () => void }) {
  if ('busy' in said)
    return (
      <div className="dp-said" role="status">
        Reading the PDF…
      </div>
    )
  if ('error' in said)
    return (
      <div className="dp-said bad" role="status">
        <p>{said.error}</p>
        <Help />
        <Button native size="sm">
          <button type="button" className="mini" onClick={onClose}>
            Close
          </button>
        </Button>
      </div>
    )
  const c = said.done.character
  const d = derive(c)
  const line = levelLine(d)
  return (
    <div className="dp-said" role="status">
      <p>
        <strong>Added {callName(c)}</strong> ({line}) from Demiplane.{' '}
        <a href={href.sheet(c.id)}>Open the sheet</a> or{' '}
        <a href={href.build(c.id)}>check the build</a>.
      </p>
      {said.done.notes.length > 0 && (
        <>
          <p>What to check:</p>
          <ul>
            {said.done.notes.map(n => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
      <Button native size="sm">
        <button type="button" className="mini" onClick={onClose}>
          Close
        </button>
      </Button>
    </div>
  )
}

export function Help() {
  return (
    <p className="dp-help">
      In Demiplane, open the character’s sheet, choose the menu beside its name, then Export to PDF.
      Pick that file here: it is read in this browser and not uploaded.
    </p>
  )
}

/**
 * On the creation steps: what the import said to check, kept on the
 * character until the player deletes each note.
 */
export function ImportNotes({
  c,
  set
}: {
  c: Character
  set: (change: (c: Character) => Character) => void
}) {
  const notes = c.importNotes ?? []
  if (!notes.length) return null
  const drop = (i: number) =>
    set(x => {
      const left = (x.importNotes ?? []).filter((_, j) => j !== i)
      const { importNotes: _, ...rest } = x
      return left.length ? { ...x, importNotes: left } : rest
    })
  return (
    <section className="dp-said dp-notes" aria-label="Import notes">
      <h2>From Demiplane: check these</h2>
      <ul>
        {notes.map((n, i) => (
          <li key={n}>
            <span>{n}</span>
            <button
              type="button"
              className="x"
              aria-label="Delete this note"
              title="Delete this note"
              onClick={() => drop(i)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
