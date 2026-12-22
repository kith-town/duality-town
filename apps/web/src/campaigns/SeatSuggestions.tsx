/** The GM's suggestions on a player's own character: on the Builder's sheet, the campaign page and the seat's sheet. */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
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

export function SuggestionText({ s, c }: { s: Suggestion; c: Character | null }) {
  const lines = linesOf(s, c)
  return (
    <span className="suggestion-text">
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
  away = false
}: {
  tableId: string
  waiting: Suggestion[]
  /** The character the player brought, as the room has it. */
  assigned: Character
  /** On a tab that doesn't list them: only the last one's Undo shows. */
  away?: boolean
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
  // The toast outlives the list: applying the last suggestion empties it.
  return (
    <>
      {waiting.length > 0 && !away && (
        <section className="suggest mine" aria-label="Suggestions from your GM">
          <h2 className="pane-head">
            Suggested by your GM<span className="stat-label">{waiting.length}</span>
          </h2>
          <ul className="suggestions">
            {waiting.map(s => (
              <li key={s.id} className="suggestion">
                <SuggestionText s={s} c={mine ?? assigned} />
                <span className="suggestion-acts">
                  <Button native size="sm" variant="primary">
                    <button
                      type="button"
                      className="mini gold"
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

/**
 * Says the GM suggested something while the suggestions are out of sight: over
 * the page's foot, taking no room in it. It leads to them (`at`, their element's id).
 */
export function SuggestedNote({
  waiting,
  at,
  away
}: {
  waiting: number
  at: string
  /** On another tab, where the suggestions are not drawn: the address that has them. */
  away?: string
}) {
  const [seen, setSeen] = useState(true)
  useEffect(() => {
    const list = waiting > 0 ? document.getElementById(at) : null
    if (!list) return
    const watch = new IntersectionObserver(entries => setSeen(!!entries.at(-1)?.isIntersecting))
    watch.observe(list)
    return () => watch.disconnect()
  }, [waiting, at])
  return (
    <div className="suggest-note" role="status">
      {waiting > 0 && (away || !seen) && (
        <a href={away ?? `#${at}`}>
          {waiting === 1 ? 'Your GM suggested something' : `Your GM made ${waiting} suggestions`}
        </a>
      )}
    </div>
  )
}
