/**
 * Long-term projects (SRD 2.0 p.52, "Work on a Project"; p.184, "Projects
 * During Downtime").
 *
 * With GM approval a PC pursues a project, such as deciphering an ancient text
 * or crafting a new weapon. The first time they start it, it gets a countdown
 * (a Progress Countdown). Each time they make the Work on a Project downtime
 * move in a long rest, it either advances automatically or they make an
 * action roll to advance it, as the GM chooses: simple projects advance, complex
 * ones need a roll. A rolled advance follows the dynamic countdown chart
 * (p.91): Critical 3, Success with Hope 2, Success with Fear 1, Failure 0. A
 * countdown advances by ticking down 1; at 0 the project is done.
 */
import { dynamicTicks, type RollResult } from '../campaigns/encounter'

export type Project = {
  id: string
  name: string
  /** What it is, in the player's words. Empty when there is none. */
  note: string
  /** The countdown's starting value, as the GM set it. */
  start: number
  /** What is left of the countdown: done at 0. */
  value: number
  /** The GM's choice: each move makes an action roll (true) or advances by 1 (false). */
  roll: boolean
}

/** The largest countdown the sheet draws. */
export const MAX_START = 30
export const MAX_PROJECTS = 20
export const MAX_PROJECT_NAME = 80
export const MAX_PROJECT_NOTE = 300

const whole = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback

/** A project, tidied: trimmed text, a countdown from 1 to 30 and what is left of it. */
export function project(p: {
  id: string
  name: string
  note?: string
  start?: number
  value?: number
  roll?: boolean
}): Project {
  const start = whole(p.start, 1, MAX_START, 4)
  return {
    id: String(p.id).slice(0, 40),
    name: String(p.name ?? '')
      .trim()
      .slice(0, MAX_PROJECT_NAME),
    note: String(p.note ?? '')
      .trim()
      .slice(0, MAX_PROJECT_NOTE),
    start,
    value: whole(p.value, 0, start, start),
    roll: p.roll === true,
  }
}

/** Projects from an older or imported save: kept only when they have an id and a name. */
export function cleanProjects(x: unknown): Project[] {
  if (!Array.isArray(x)) return []
  return x
    .filter((p): p is Project => !!p && typeof p === 'object' && typeof p.id === 'string')
    .map(project)
    .filter((p) => p.name)
    .slice(0, MAX_PROJECTS)
}

/** How many ticks are done: the boxes filled in. */
export const ticked = (p: Pick<Project, 'start' | 'value'>) => p.start - p.value

export const isDone = (p: Pick<Project, 'value'>) => p.value === 0

/** The project advanced (ticked down) by some amount, never below 0. */
export const advance = (p: Project, by: number): Project => ({
  ...p,
  value: Math.max(0, Math.min(p.start, p.value - by)),
})

/** The project with `n` boxes filled in, as when the player ticks it by hand. */
export const withTicked = <P extends Pick<Project, 'start' | 'value'>>(p: P, n: number): P => ({
  ...p,
  value: p.start - Math.max(0, Math.min(p.start, n)),
})

/** How far one Work on a Project move advances it: 1, or by the roll's result (p.91). */
export function progressFor(p: Project, result?: RollResult): number {
  if (!p.roll) return 1
  return result ? dynamicTicks('progress', result) : 0
}

/** The roll results as the progress chart groups them: both failures advance nothing. */
export const PROJECT_RESULTS: { key: RollResult; label: string }[] = [
  { key: 'crit', label: 'Critical success' },
  { key: 'hope', label: 'Success with Hope' },
  { key: 'fear', label: 'Success with Fear' },
  { key: 'fail-hope', label: 'Failure' },
]

/** "3 of 6 left", or "Done". */
export const leftText = (p: Pick<Project, 'start' | 'value'>) =>
  isDone(p) ? 'Done' : `${p.value} of ${p.start} left`

/** How the GM said it advances. */
export const modeText = (p: Pick<Project, 'roll'>) =>
  p.roll ? 'Action roll to advance' : 'Advances each time you work on it'
