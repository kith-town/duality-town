/** The session's rolls for a character, and the button that opens the dice tray. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'

type Entry = {
  id: number
  label: string
  result: string
  detail: string
  tone: 'hope' | 'fear' | 'critical' | 'damage'
}

const KEEP = 20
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

/** Opens the tray from a fixed place on the sheet; shows the last result. */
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
        {log[0] && <small>{log[0].result}</small>}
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
