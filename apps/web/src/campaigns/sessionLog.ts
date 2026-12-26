/** The session log as "Start session" reads and writes it (`LiveTable.tsx`). */

import { newId } from '../lib/newId'
import type { Session } from './campaign'

const newest = (log: Session[]) => [...log].sort((a, b) => b.number - a.number)[0]

/**
 * Which session today is, whether the button started it already, and whether it is only logged:
 * a GM who wrote it down by hand first has not started it.
 */
export function sessionToday(
  log: Session[],
  today: string
): { number: number; started: boolean; logged: boolean } {
  const running = newest(log.filter(s => s.started === today))
  if (running) return { number: running.number, started: true, logged: true }
  const last = newest(log)
  const logged = last?.date === today
  return { number: logged ? last.number : (last?.number ?? 0) + 1, started: false, logged }
}

/** The log once today's session is started. */
export function startToday(log: Session[], today: string): Session[] {
  const { number, started, logged } = sessionToday(log, today)
  if (started) return log
  if (logged) return log.map(s => (s.number === number ? { ...s, started: today } : s))
  return [...log, { id: newId(), number, date: today, title: '', notes: '', started: today }]
}
