/** The GM's suggestions on a player's own character: on the Builder's sheet, the campaign page and the seat's sheet. */

import { Button } from 'kithtown/ui/react/button'
import { say } from 'kithtown/ui/say'
import { useEffect, useRef, useState } from 'react'
import { describeMarks, summarize } from '../builder/changes'
import { type Character, clampPlay, type Play } from '../builder/character'
import { allCharacters, updateCharacter, useCharacters } from '../builder/store'
import { useSyncStatus as useCharacterSync } from '../builder/sync'
import { type Toast, UndoToast } from '../builder/UndoToast'
import { dropUndo, onOffer } from '../lib/undo'
import type { Suggestion } from '../table/protocol'
import { sendTo } from '../table/socket'
import { applySuggestion, changesSheet, linesOf } from './suggestions'

/** Those marks of a character, to see whether they changed since. */
const marksIn = (play: Play, keys: (keyof Play)[]) => JSON.stringify(keys.map(k => play[k]))

export function SuggestionText({
  s,
  c,
  by
}: {
  s: Suggestion
  c: Character | null
  /** Whose it is, where no heading says so. */
  by?: string
}) {
  const lines = linesOf(s, c)
  return (
    <span className="suggestion-text">
      {by && <span className="suggest-by">{by}</span>}
      {lines.map(l => (
        <b key={l}>{l}</b>
      ))}
      {s.note && <q>{s.note}</q>}
    </span>
  )
}

/**
 * The GM's suggestions for the player's own character. Applying one changes
 * the sheet in the Builder (which sends it on to the campaign); turning it
 * down only clears it.
 */
export function Suggestions({
  tableId,
  waiting,
  assigned,
  away = false,
  brief = false
}: {
  tableId: string
  waiting: Suggestion[]
  /** The character the player brought, as the room has it. */
  assigned: Character
  /** On a tab that doesn't list them: only the last one's Undo shows. */
  away?: boolean
  /** On a page they are not the first thing of: a line each on a phone. */
  brief?: boolean
}) {
  useCharacterSync()
  const characters = useCharacters()
  const mine = characters.find(x => x.id === assigned.id) ?? null
  /** The marks the last applied suggestion changed, as they were before: Undo puts them back. */
  const [back, setBack] = useState<{ id: string; play: Partial<Play>; left: string } | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [lost, setLost] = useState(false)
  const settle = (s: Suggestion, apply: boolean) => {
    // The table hears first: a change applied while it can't would be offered again.
    const heard = sendTo(tableId, { type: 'resolve', id: s.id, applied: apply })
    setLost(!heard)
    if (!heard) return
    if (apply && mine && changesSheet(s)) {
      // This change's own Undo takes the place of an earlier mark's.
      dropUndo()
      const was = mine.play
      // Held to what the sheet can carry, as it will be saved.
      const now = clampPlay(applySuggestion(mine, s)).play
      const keys = (Object.keys(now) as (keyof Play)[]).filter(k => now[k] !== was[k])
      updateCharacter(mine.id, x => applySuggestion(x, s))
      const saved = allCharacters().find(x => x.id === mine.id)?.play ?? now
      setBack({
        id: mine.id,
        play: Object.fromEntries(keys.map(k => [k, was[k]])),
        left: marksIn(saved, keys)
      })
      setToast(t => ({
        text: summarize(['Applied your GM’s suggestion', ...describeMarks(was, now)]),
        n: (t?.n ?? 0) + 1
      }))
    }
  }
  // Marked again since: Undo would wipe that too.
  const changed =
    back !== null &&
    mine !== null &&
    marksIn(mine.play, Object.keys(back.play) as (keyof Play)[]) !== back.left
  useEffect(() => {
    if (!changed) return
    setBack(null)
    setToast(null)
  }, [changed])
  // One toast at a time: a mark made since has its own.
  useEffect(() => onOffer(() => setToast(null)), [])
  const undo = () => {
    if (back) updateCharacter(back.id, x => ({ ...x, play: { ...x.play, ...back.play } }))
    setBack(null)
    setToast(null)
  }
  // Said as one arrives: it takes its place at the top of the sheet, wherever the page is scrolled to.
  const count = useRef(waiting.length)
  useEffect(() => {
    if (waiting.length > count.current) say(suggested(waiting.length))
    count.current = waiting.length
  }, [waiting.length])
  // The toast outlives the list: applying the last suggestion empties it.
  return (
    <>
      {waiting.length > 0 && !away && (
        <section
          className={brief ? 'suggest mine brief' : 'suggest mine'}
          aria-label="Suggestions from your GM"
        >
          <h2>Suggested by your GM</h2>
          <ul className="suggestions">
            {waiting.map(s => (
              <li key={s.id} className="suggestion">
                <SuggestionText s={s} c={mine ?? assigned} by="From your GM" />
                <span className="suggestion-acts">
                  <Button native size="sm" variant="primary">
                    <button
                      type="button"
                      className="go"
                      disabled={changesSheet(s) && !mine}
                      title={
                        changesSheet(s) && !mine
                          ? 'This character is on another device: apply it there'
                          : undefined
                      }
                      onClick={() => settle(s, true)}
                    >
                      {changesSheet(s) ? 'Apply' : 'Done'}
                    </button>
                  </Button>
                  <Button native size="sm">
                    <button type="button" className="mini" onClick={() => settle(s, false)}>
                      Turn down
                    </button>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          {lost && (
            <p className="live-error" role="alert">
              Not connected to the campaign. Try again in a moment.
            </p>
          )}
        </section>
      )}
      <UndoToast toast={toast} onUndo={undo} onClose={() => setToast(null)} />
    </>
  )
}

/** On the name of the tab that lists them. */
export const suggestedDot = (waiting: number): string | undefined =>
  waiting ? suggested(waiting) : undefined

/** On a tab that doesn't list them: that the GM suggested something, and the way there. */
export function SuggestedLine({ waiting, to }: { waiting: number; to: string }) {
  if (!waiting) return null
  return (
    <p className="suggestion suggestion-line">
      <b>{suggested(waiting)}</b>
      <a href={to}>{waiting === 1 ? 'See it' : 'See them'}</a>
    </p>
  )
}

const suggested = (n: number) =>
  n === 1 ? 'Your GM suggested something' : `Your GM made ${n} suggestions`
