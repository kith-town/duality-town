/** The session's rolls for a character, and the button that opens the dice tray. */
import { Button } from 'kithtown/ui/react/button'
import { say as sayAloud } from 'kithtown/ui/say'
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { sayAfter } from '../lib/sayAfter'
import { useTable } from '../table/socket'
import { refreshTables, useTables } from '../table/tables'
import type { Character, Play } from './character'
import type { Party } from './party'
import { OWN_SESSIONS } from './sessions'

type Entry = {
  id: number
  label: string
  result: string
  detail: string
  tone: 'hope' | 'fear' | 'critical' | 'damage'
  /** The sessions counted when it was rolled. */
  sessions?: Play['sessions']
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

/**
 * Whether a roll made when the sessions counted `then` is of the session they count `now`: none
 * was started since, on the sheet or at a table. Undo takes a count back, and its rolls return.
 */
export const inSession = (
  then: Play['sessions'] | undefined,
  now: Play['sessions'] | undefined
): boolean =>
  !then ||
  Object.entries(now ?? {}).every(([at, n]) =>
    // A table not joined yet at the time had no count: joining starts no session.
    at in then || at === OWN_SESSIONS ? n <= (then[at] ?? 0) : true
  )

/** The rolls with the count of each table joined since: from here its next session is a new one. */
export function withTables<E extends Pick<Entry, 'sessions'>>(
  log: E[],
  now: Play['sessions'] | undefined
): E[] {
  const joined = (then: Play['sessions'] = {}) =>
    Object.entries(now ?? {}).filter(([at]) => at !== OWN_SESSIONS && !(at in then))
  if (!log.some(e => joined(e.sessions).length)) return log
  return log.map(e => ({
    ...e,
    sessions: { ...e.sessions, ...Object.fromEntries(joined(e.sessions)) }
  }))
}

/** The session's rolls for a character, newest first, kept in sessionStorage. */
export function useRollLog(id: string, sessions: Play['sessions'] | undefined) {
  const [log, setLog] = useState<Entry[]>(() => readLog(id))
  const change = (next: (old: Entry[]) => Entry[]) =>
    setLog(old => {
      const list = next(old)
      if (list === old) return old
      try {
        sessionStorage.setItem(logKey(id), JSON.stringify(list))
      } catch {
        // A full or blocked store only costs the log.
      }
      return list
    })
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new count asks for this
  useEffect(() => change(old => withTables(old, sessions)), [sessions])
  const keep = (entry: Omit<Entry, 'id' | 'sessions'>) =>
    change(old =>
      [{ ...entry, id: Date.now() + Math.random(), sessions: sessions ?? {} }, ...old].slice(
        0,
        KEEP
      )
    )
  return { log: log.filter(e => inSession(e.sessions, sessions)), keep }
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

const LOST = 'Not connected to the campaign: tell your GM about this roll.'
const GM_LOST = 'The campaign didn’t get this roll.'

/** Keeps a roll in the log, says it to a screen reader and shows it to the campaign's table, when the character plays at one. */
export function useTableRolls(
  keep: RollLog['keep'],
  c: Character,
  party: Party | null | undefined
): {
  /** `marked`: what the roll changed on the sheet, said after it. */
  say: (entry: Omit<Entry, 'id' | 'sessions'>, fear?: number, marked?: string[]) => void
  told: ReactNode
} {
  const [sent, setSent] = useState<{ id: string | null; seen?: true } | null>(null)
  const plays = usePlaysAt(c.campaign?.table ?? null)
  const [late, setLate] = useState(false)
  const say = (entry: Omit<Entry, 'id' | 'sessions'>, fear = 0, marked: string[] = []) => {
    keep(entry)
    sayAfter([`${entry.label}: ${entry.result}`, ...marked].map(x => `${x}.`).join(' '))
    // A character of a campaign whose table has not answered yet has nobody to show it to.
    if (!party?.share && !plays) return setSent(null)
    setLate(false)
    setSent({
      id: party?.share?.({ ...entry, who: c.name || 'An unnamed character', fear }) ?? null
    })
  }
  const shown = !!sent?.id && !!party?.shown?.includes(sent.id)
  // Said once: the room sends only its newest rolls, and this one may not be among them for long.
  useEffect(() => {
    if (shown) setSent(s => s && { ...s, seen: true })
  }, [shown])
  const seen = shown || !!sent?.seen
  useEffect(() => {
    if (!sent?.id || seen) return
    const t = setTimeout(() => setLate(true), TABLE_ANSWERS_MS)
    return () => clearTimeout(t)
  }, [sent, seen])
  const refused = sent?.id && party?.gm?.refused?.id === sent.id ? party.gm.refused.why : null
  const lost = sent !== null && !seen && (late || sent.id === null || refused !== null)
  const why = refused ?? (party?.gm ? GM_LOST : LOST)
  useEffect(() => {
    if (lost) sayAloud(why)
  }, [lost, why])
  const told = sent && (
    <p className={lost ? 'dice-told lost' : 'dice-told'}>
      {seen
        ? `Everyone in ${party?.name || 'the campaign'} can see this roll.`
        : lost
          ? why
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
