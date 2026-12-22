/** The session's rolls for a character, and the button that opens the dice tray. */
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { useTable } from '../table/socket'
import { refreshTables, useTables } from '../table/tables'
import type { Character } from './character'
import type { Party } from './party'

type Entry = {
  id: number
  label: string
  result: string
  detail: string
  tone: 'hope' | 'fear' | 'critical' | 'damage'
}

const KEEP = 20
/** A roll the table has not shown by then did not reach it. */
const TABLE_ANSWERS_MS = 5000
const logKey = (id: string) => `duality.rolls.${id}`

function readLog(id: string): Entry[] {
  try {
    const raw = sessionStorage.getItem(logKey(id))
    return raw ? (JSON.parse(raw) as Entry[]) : []
  } catch {
    return []
  }
}

/** The session's rolls for a character, newest first, kept in sessionStorage. */
export function useRollLog(id: string) {
  const [log, setLog] = useState<Entry[]>(() => readLog(id))
  const keep = (entry: Omit<Entry, 'id'>) =>
    setLog(old => {
      const next = [{ ...entry, id: Date.now() + Math.random() }, ...old].slice(0, KEEP)
      try {
        sessionStorage.setItem(logKey(id), JSON.stringify(next))
      } catch {
        // A full or blocked store only costs the log.
      }
      return next
    })
  return { log, keep }
}
export type RollLog = ReturnType<typeof useRollLog>

/** Whether the player still plays at this table, as far as this browser knows: they may have been removed. */
function usePlaysAt(id: string | null): boolean {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { loaded, tables, error } = useTables()
  const listed = tables.some(t => t.id === id)
  const { status } = useTable(listed ? id : null)
  const known = session.status === 'signedIn' && loaded && !error
  // Joined on another device since this page read the list.
  const missing = id !== null && known && !listed
  useEffect(() => {
    if (missing) void refreshTables()
  }, [missing, id])
  if (id === null || status === 'ended' || status === 'refused') return false
  return listed || !known
}

/** Keeps a roll in the log and shows it to the campaign's table, when the character plays at one. */
export function useTableRolls(
  keep: RollLog['keep'],
  c: Character,
  party: Party | null | undefined
): { say: (entry: Omit<Entry, 'id'>, fear?: number) => void; told: ReactNode } {
  const [sent, setSent] = useState<{ id: string | null; seen?: true } | null>(null)
  const plays = usePlaysAt(c.campaign?.table ?? null)
  const [late, setLate] = useState(false)
  const say = (entry: Omit<Entry, 'id'>, fear = 0) => {
    keep(entry)
    // A character of a campaign whose table has not answered yet has nobody to show it to.
    if (!party?.share && !plays) return setSent(null)
    setLate(false)
    setSent({
      id: party?.share?.({ ...entry, who: c.name || 'An unnamed character', fear }) ?? null
    })
  }
  const shown = !!sent?.id && !!party?.shown?.includes(sent.id)
  // Said once: the table lets go of its rolls when the next session starts.
  useEffect(() => {
    if (shown) setSent(s => s && { ...s, seen: true })
  }, [shown])
  const seen = shown || !!sent?.seen
  useEffect(() => {
    if (!sent?.id || seen) return
    const t = setTimeout(() => setLate(true), TABLE_ANSWERS_MS)
    return () => clearTimeout(t)
  }, [sent, seen])
  const lost = sent !== null && !seen && (late || sent.id === null)
  const told = sent && (
    <p className={lost ? 'dice-told lost' : 'dice-told'}>
      {seen
        ? `Everyone in ${party?.name || 'the campaign'} can see this roll.`
        : lost
          ? 'Not connected to the campaign: tell your GM about this roll.'
          : 'Showing it to the campaign…'}
    </p>
  )
  return { say, told }
}

/**
 * Opens the tray from a fixed place on the sheet. It says the last result to a screen
 * reader alone: drawn here it widened the button and pushed the row about.
 */
export function DiceButton({
  log,
  onOpen,
  className = 'btn dice-btn',
  tabbable = true
}: {
  log: RollLog['log']
  onOpen: () => void
  className?: string
  tabbable?: boolean
}) {
  return (
    <Button native>
      <button
        type="button"
        className={className}
        tabIndex={tabbable ? 0 : -1}
        aria-label={log[0] ? `Roll, last roll ${log[0].result}` : 'Roll'}
        title="2d12 Duality dice: a Hope die and a Fear die"
        onClick={onOpen}
      >
        <DieGlyph />
        <span className="dice-word">Roll</span>
      </button>
    </Button>
  )
}

/** Our split d12, as the site's mark draws it. */
export function DieGlyph() {
  return (
    <svg className="die-glyph" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 1.5 15 3.1 18.1 7.4V12.6L15 16.9 10 18.5 5 16.9 1.9 12.6V7.4L5 3.1z" />
    </svg>
  )
}
