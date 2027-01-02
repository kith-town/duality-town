/**
 * What the campaign's GM changed on a sheet: on its Log for its player and the GM alike, and for the
 * player a line over the sheet of what they missed. Only the player takes an edit back.
 */
import { type LogRow, sameValue, takenBack } from 'kithtown/saving'
import { readGmEdits, sawGmEdits, unseenGmEdits } from 'kithtown/saving/browser'
import { GmEdits as Missed } from 'kithtown/ui/react/gm-edits'
import { useEffect, useRef, useState } from 'react'
import { SEEN } from '../lib/gmEditsSeen'
import { navigate } from '../lib/router'
import { sayAfter } from '../lib/sayAfter'
import { cap } from '../lib/words'
import { describeMarks } from './changes'
import { type Character, newCharacter, type Play } from './character'
import { find } from './data'
import { characterNow, href, updateCharacter } from './store'
import { characterSync } from './sync'

/** One edit: what it changed, a line to each thing, and the log's rows it is made of. */
type Edit = { id: string; at: number; lines: string[]; rows: LogRow[] }

const cardName = (owner: string) =>
  owner.startsWith('card:') ? find.card(owner.slice('card:'.length))?.name : undefined

/** A field of the sheet in words: "skinDeep" reads "skin deep". */
const inWords = (field: string) => field.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`)
const fieldLine = (field: string) => `${cap(inWords(field))} changed`

/** The log's rows, one a field, as edits, newest first. */
export function editsOf(rows: readonly LogRow[]): Edit[] {
  const edits = new Map<string, Edit>()
  for (const row of rows) {
    const id = row._id.slice(0, -row.field.length - 1)
    const edit = edits.get(id) ?? { id, at: row.ts, lines: [], rows: [] }
    edits.set(id, edit)
    edit.rows.push(row)
    if (row.field === 'play') edit.lines.push(...playLines(filled(row.before), filled(row.after)))
    else edit.lines.push(fieldLine(row.field))
  }
  return [...edits.values()].filter(edit => edit.lines.length > 0)
}

/** Marks as a sheet reads them: an older save lacks some. */
const filled = (marks: unknown): Play => ({ ...newCharacter('').play, ...(marks as Play | null) })

/** The marks that differ between two copies, as the second has them. The notes are never a GM's. */
const movedMarks = (before: Play, after: Play) =>
  Object.entries(after).filter(
    ([key, value]) => key !== 'notes' && !sameValue(value, before[key as keyof Play])
  )

/** What differs between two copies of the marks. */
function playLines(before: Play, after: Play): string[] {
  const moved = movedMarks(before, after)
  const lines = describeMarks(before, Object.fromEntries(moved), cardName)
  return moved.length > 0 && lines.length === 0 ? ['Sheet updated'] : lines
}

/** What the sheet calls something else than its own field's name. */
const NAMES: Partial<Record<keyof Play | keyof Character, string>> = {
  primary: 'primary weapon',
  secondary: 'secondary weapon',
  carried: 'carried weapons',
  hp: 'Hit Points',
  stress: 'Stress',
  armor: 'Armor Slots',
  hope: 'Hope',
  vault: 'domain cards',
  loadoutMax: 'loadout',
  spent: 'inventory',
  feed: 'Feed',
  used: 'used features',
  shortRests: 'rests',
  beastform: 'Beastform',
  beastBase: 'Beastform',
  beastTrait: 'Beastform',
  companionStress: 'companion Stress',
  counters: 'tokens',
  prayer: 'Prayer Dice',
  death: 'death move',
  rules: 'campaign rules',
  ruleText: 'campaign rules'
}

/** What these edits changed, each thing once, as the sheet calls it. */
export const changedIn = (rows: readonly LogRow[]): string[] => [
  ...new Set(
    rows.flatMap(({ field, before, after }) =>
      field === 'play'
        ? movedMarks(filled(before), filled(after)).map(
            ([key]) => NAMES[key as keyof Play] ?? inWords(key)
          )
        : [NAMES[field as keyof Character] ?? inWords(field)]
    )
  )
]

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)

/** `now` with one move, `before` to `after`, taken back, but for what has changed since. */
function wayBack(now: unknown, before: unknown, after: unknown): unknown {
  if (sameValue(now ?? null, after ?? null)) return before
  if ([now, before, after].every(Array.isArray))
    return takenBack([{ field: 'list', before, after }], { list: now }).list
  if (!isRecord(now) || !isRecord(before) || !isRecord(after)) return now
  const next = { ...now }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (sameValue(before[key] ?? null, after[key] ?? null)) continue
    const value = wayBack(now[key], before[key], after[key])
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

/** Lists read by position, an answer to each question. */
const ANSWERS: readonly string[] = ['background', 'connections'] satisfies (keyof Character)[]

/** `now` with the answers a GM wrote taken back, but for those written again since. */
function answersBack(now: readonly string[], before: readonly string[], after: readonly string[]) {
  const size = Math.max(now.length, before.length, after.length)
  const back = Array.from({ length: size }, (_, i) => {
    const [is, was, became] = [now[i] ?? '', before[i] ?? '', after[i] ?? '']
    return is === became ? was : is
  })
  while (back.length > now.length && back.at(-1) === '') back.pop()
  return back
}

type Lists = Record<string, string[]>

/** The same for what each feature had the player write: a list to each. */
function picksBack(now: Lists, before: Lists, after: Lists): Lists | undefined {
  const names = [...new Set([now, before, after].flatMap(x => Object.keys(x)))]
  const back = names.flatMap(name => {
    const list = answersBack(now[name] ?? [], before[name] ?? [], after[name] ?? [])
    return before[name] || list.some(Boolean) ? [[name, list] as const] : []
  })
  return back.length ? Object.fromEntries(back) : undefined
}

/** The character with one GM edit taken back; the same one when nothing of it still stands. */
export function withoutEdit(c: Character, rows: readonly LogRow[]): Character {
  const blank = newCharacter(c.id)
  const next: Record<string, unknown> = { ...c }
  for (const { field, before, after } of rows) {
    const key = field as keyof Character
    const back =
      field === 'play'
        ? { ...(wayBack(c.play, filled(before), filled(after)) as Play), notes: c.play.notes }
        : ANSWERS.includes(field)
          ? answersBack(c[key] as string[], (before ?? []) as string[], (after ?? []) as string[])
          : field === 'picks'
            ? picksBack(c.picks ?? {}, (before ?? {}) as Lists, (after ?? {}) as Lists)
            : wayBack(c[key], before ?? blank[key], after ?? blank[key])
    if (back === undefined) delete next[field]
    else next[field] = back
  }
  return sameValue(next, c) ? c : (next as Character)
}

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })

/** `c`: the player's own, whose edits they may take back. */
export function GmEdits({ rows, c }: { rows: readonly LogRow[]; c?: Character }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const edits = editsOf(rows)
  if (!edits.length) return null
  const undo = (edit: Edit) => {
    const now = c && characterNow(c.id)
    if (!now) return
    updateCharacter(now.id, x => withoutEdit(x, edit.rows))
    sayAfter('Undone')
    // The button goes with its work done.
    heading.current?.focus({ preventScroll: true })
  }
  return (
    <div>
      <h2 ref={heading} tabIndex={-1}>
        GM edits
      </h2>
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
            {c && withoutEdit(c, edit.rows) !== c && (
              <button
                type="button"
                className="mini log-undo"
                aria-label={`Undo: ${edit.lines.join(', ')}`}
                onClick={() => undo(edit)}
              >
                Undo
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

/**
 * The GM's edits of the player's own character, as their account has them, and what of them to say
 * over the sheet: those made since they last saw any, worked out once, as the sheet opens. The Log
 * shows them all, so opening it is seeing them.
 */
export function useGmEdits(c: Character, onLog: boolean) {
  const [rows, setRows] = useState<readonly LogRow[]>([])
  const [missed, setMissed] = useState<readonly string[] | null>(null)
  const saved = characterSync.useSyncStatus() === 'saved'
  // Off the Log only what was missed is asked for, once; only a campaign has a GM.
  const wanted = saved && (onLog || (missed === null && !!c.campaign))
  // biome-ignore lint/correctness/useExhaustiveDependencies: on the Log, a change asks again
  useEffect(() => {
    if (!wanted) return
    let here = true
    readGmEdits('/api/characters/', c.id).then(
      edits => {
        if (!here) return
        setRows(edits)
        const news = onLog ? [] : changedIn(unseenGmEdits(SEEN, c.id, edits))
        // With nothing to say here, the header counts none either.
        if (news.length === 0) sawGmEdits(SEEN, c.id, edits)
        setMissed(news)
      },
      // The sheet stands without them.
      () => {}
    )
    return () => {
      here = false
    }
  }, [wanted, onLog, c.id, onLog && c.updatedAt])
  const seen = () => {
    sawGmEdits(SEEN, c.id, rows)
    setMissed([])
  }
  return { rows, missed: missed ?? [], seen }
}

/** Over the player's own sheet: what their GM changed while they were away. */
export function GmEditsMissed({
  id,
  missed,
  seen
}: { id: string } & Pick<ReturnType<typeof useGmEdits>, 'missed' | 'seen'>) {
  if (missed.length === 0) return null
  return (
    <section className="gm-missed" aria-label="GM edits">
      <Missed
        changes={missed}
        onStSeen={seen}
        onStSee={() => {
          seen()
          navigate(href.sheetPage(id, 'log'))
        }}
      />
    </section>
  )
}
