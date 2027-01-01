/** On a sheet's Log: what the campaign's GM changed on it, for its player and the GM alike. */
import type { LogRow } from 'kithtown/saving'
import { readGmEdits } from 'kithtown/saving/browser'
import { useEffect, useState } from 'react'
import { cap } from '../lib/words'
import { describeMarks } from './changes'
import { type Character, newCharacter, type Play } from './character'
import { find } from './data'
import { characterSync } from './sync'

/** One edit: what it changed, a line to each thing. */
type Edit = { id: string; at: number; lines: string[] }

const cardName = (owner: string) =>
  owner.startsWith('card:') ? find.card(owner.slice('card:'.length))?.name : undefined

/** A field of the sheet in words: "skinDeep" reads "Skin deep changed". */
const fieldLine = (field: string) =>
  `${cap(field.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`))} changed`

/** The log's rows, one a field, as edits, newest first. */
export function editsOf(rows: readonly LogRow[]): Edit[] {
  const edits = new Map<string, Edit>()
  for (const row of rows) {
    const id = row._id.slice(0, -row.field.length - 1)
    const edit = edits.get(id) ?? { id, at: row.ts, lines: [] }
    edits.set(id, edit)
    if (row.field === 'play') edit.lines.push(...playLines(filled(row.before), filled(row.after)))
    else edit.lines.push(fieldLine(row.field))
  }
  return [...edits.values()].filter(edit => edit.lines.length > 0)
}

/** Marks as a sheet reads them: an older save lacks some. */
const filled = (marks: unknown): Play => ({ ...newCharacter('').play, ...(marks as Play | null) })

/** What differs between two copies of the marks. */
function playLines(before: Play, after: Play): string[] {
  const moved = Object.entries(after).filter(
    ([key, value]) =>
      key !== 'notes' && JSON.stringify(value) !== JSON.stringify(before[key as keyof Play])
  )
  const lines = describeMarks(before, Object.fromEntries(moved), cardName)
  return moved.length > 0 && lines.length === 0 ? ['Sheet updated'] : lines
}

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })

export function GmEdits({ rows }: { rows: readonly LogRow[] }) {
  const edits = editsOf(rows)
  if (!edits.length) return null
  return (
    <div>
      <h2>GM edits</h2>
      <ol className="log-list level-ups">
        {edits.map(edit => (
          <li key={edit.id}>
            <b>
              <time dateTime={new Date(edit.at).toISOString()}>{when(edit.at)}</time>
            </b>
            <ul>
              {edit.lines.map((line, n) => (
                <li key={n}>{line}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Those of the player's own character, as their account has them. */
export function OwnGmEdits({ c }: { c: Character }) {
  const [rows, setRows] = useState<readonly LogRow[]>([])
  const sync = characterSync.useSyncStatus()
  const saved = sync === 'saved'
  useEffect(() => {
    if (!saved) return
    let here = true
    readGmEdits('/api/characters/', c.id).then(
      edits => here && setRows(edits),
      // The rest of the Log stands without them.
      () => {}
    )
    return () => {
      here = false
    }
  }, [saved, c.id, c.updatedAt])
  return <GmEdits rows={rows} />
}
