/**
 * What a live table's room and its sockets say to each other (docs/adr/004-live-table.md).
 * Shared by the room (`src/server/table/`) and the browser (`src/table/`), so
 * neither side guesses the other's shapes.
 *
 * The room answers every change with one `table` snapshot to every socket: a
 * table holds a GM and a handful of players, so the whole state is a few
 * kilobytes and a diff protocol would buy nothing.
 */
import { CONDITIONS } from '../builder/character'
import { MAX_PROJECT_NAME, MAX_PROJECTS, MAX_START } from '../builder/projects'
import type { Countdown } from '../campaigns/encounter'
import { type Rules, readRules } from '../campaigns/rulesets'

/** The subprotocol a table socket speaks; the room refuses a socket without it. */
export const TABLE_PROTOCOL = 'duality-table.v1'

/** Sent by the browser to keep a socket open; the room answers `PONG` without waking. */
export const PING = 'ping'
export const PONG = 'pong'

/** Close codes the browser acts on (4000 to 4999 are an application's own). */
export const CLOSED = {
  /** The GM closed the table: stop reconnecting. */
  tableClosed: 4001,
  /** This player was removed from the table: stop reconnecting. */
  removed: 4002,
} as const

export const MAX_FEAR = 12
export const MAX_COUNTDOWNS = 40
/** A character body, the Builder's JSON: a full level 10 sheet is well under this. */
export const MAX_CHARACTER_BYTES = 64 * 1024
export const MAX_NAME = 80
/** A campaign's rules, the GM's own text included. */
export const MAX_RULES_BYTES = 96 * 1024

export type Role = 'gm' | 'player'

export type Seat = {
  accountId: string
  /** The player's Discord display name. */
  name: string
  /** The character the player brought, as the Builder saves it, notes left out; null until they pick one. */
  character: unknown | null
  /** Whether a socket of theirs is open now. */
  online: boolean
}

/** The marks a suggestion may set, as the sheet keeps them. */
export const SUGGESTED_MARKS = ['hp', 'stress', 'hope', 'armor'] as const
export type SuggestedMark = (typeof SUGGESTED_MARKS)[number]
export const MAX_NOTE = 500

/**
 * A project's countdown as the GM would set it: its size, what is left, and
 * whether working on it takes an action roll. The name is for reading only.
 */
export type ProjectChange = {
  id: string
  name: string
  start: number
  value: number
  roll: boolean
}

/**
 * A change the GM suggests to a player's character. Only the owner applies
 * it, to their own sheet, or turns it down. Each part is optional: new values
 * for some marks, the whole list of conditions, a note in the GM's words.
 */
export type Suggestion = {
  id: string
  /** The player whose character it is. */
  to: string
  at: number
  marks?: Partial<Record<SuggestedMark, number>>
  conditions?: string[]
  /** Changes to the countdowns of projects the character has. */
  projects?: ProjectChange[]
  note?: string
}

/** The room as every socket sees it. */
export type TableSnapshot = {
  type: 'table'
  id: string
  /** The campaign's name, as the GM keeps it. */
  name: string
  fear: number
  countdowns: Countdown[]
  /** The optional rules the campaign plays by (`campaigns/rulesets.ts`). */
  rules: Rules
  gm: { accountId: string; name: string; online: boolean }
  seats: Seat[]
  /** Suggestions waiting: all of them for the GM, a player's own for a player. */
  suggestions: Suggestion[]
  /**
   * How many sessions the GM has started here. A player's sheet that sees it
   * rise starts a new session itself (`builder/sessions.ts`).
   */
  session: number
  /** The account this socket belongs to, and its role. */
  you: { accountId: string; role: Role }
}

/**
 * What a socket may send. The GM sets the table and suggests changes; a player
 * sets only their own character and settles suggestions made to it.
 */
export type ClientMessage =
  | { type: 'name'; name: string }
  | { type: 'fear'; fear: number }
  | { type: 'countdowns'; countdowns: Countdown[] }
  | { type: 'rules'; rules: Rules }
  | { type: 'character'; character: unknown | null }
  | ({ type: 'suggest' } & Omit<Suggestion, 'id' | 'at'>)
  | { type: 'resolve'; id: string }
  /** The GM starts a new session for the whole table. */
  | { type: 'session' }

export type ServerMessage = TableSnapshot | { type: 'refused'; reason: string }

const KINDS = new Set(['standard', 'progress', 'consequence', 'long-term'])
const int = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi

function countdown(x: unknown): Countdown | null {
  if (x === null || typeof x !== 'object') return null
  const c = x as Record<string, unknown>
  if (typeof c.id !== 'string' || c.id.length > 40) return null
  if (typeof c.name !== 'string' || typeof c.kind !== 'string' || !KINDS.has(c.kind)) return null
  if (!int(c.start, 1, 99) || !int(c.value, 0, 99) || !int(c.triggered, 0, 9999)) return null
  return {
    id: c.id,
    name: c.name.slice(0, MAX_NAME),
    kind: c.kind as Countdown['kind'],
    start: c.start,
    value: Math.min(c.value, c.start),
    loop: c.loop === true,
    triggered: c.triggered,
  }
}

/** A character body a player may bring: the Builder's shape at its outermost, and small enough. */
function character(x: unknown): unknown | null | undefined {
  if (x === null) return null
  if (typeof x !== 'object' || Array.isArray(x)) return undefined
  const c = x as Record<string, unknown>
  if (c.version !== 1 || typeof c.id !== 'string' || typeof c.play !== 'object') return undefined
  if (new TextEncoder().encode(JSON.stringify(x)).length > MAX_CHARACTER_BYTES) return undefined
  return x
}

/** A suggestion's parts, checked: null when it has none or a part is wrong. */
function suggest(m: Record<string, unknown>): ClientMessage | null {
  if (typeof m.to !== 'string' || !m.to || m.to.length > 80) return null
  const out: { type: 'suggest' } & Omit<Suggestion, 'id' | 'at'> = { type: 'suggest', to: m.to }
  if (m.marks !== undefined) {
    if (m.marks === null || typeof m.marks !== 'object' || Array.isArray(m.marks)) return null
    const marks: Partial<Record<SuggestedMark, number>> = {}
    for (const [k, v] of Object.entries(m.marks)) {
      if (!(SUGGESTED_MARKS as readonly string[]).includes(k) || !int(v, 0, 99)) return null
      marks[k as SuggestedMark] = v
    }
    if (Object.keys(marks).length) out.marks = marks
  }
  if (m.conditions !== undefined) {
    if (!Array.isArray(m.conditions)) return null
    const known = CONDITIONS as readonly string[]
    if (!m.conditions.every((x) => typeof x === 'string' && known.includes(x))) return null
    out.conditions = known.filter((x) => (m.conditions as string[]).includes(x))
  }
  if (m.projects !== undefined) {
    if (!Array.isArray(m.projects) || m.projects.length > MAX_PROJECTS) return null
    const list: ProjectChange[] = []
    for (const x of m.projects) {
      if (x === null || typeof x !== 'object') return null
      const p = x as Record<string, unknown>
      if (typeof p.id !== 'string' || !p.id || p.id.length > 40) return null
      if (typeof p.name !== 'string' || typeof p.roll !== 'boolean') return null
      if (!int(p.start, 1, MAX_START) || !int(p.value, 0, p.start)) return null
      list.push({
        id: p.id,
        name: p.name.slice(0, MAX_PROJECT_NAME),
        start: p.start,
        value: p.value,
        roll: p.roll,
      })
    }
    if (list.length) out.projects = list
  }
  if (m.note !== undefined) {
    if (typeof m.note !== 'string') return null
    const note = m.note.trim().slice(0, MAX_NOTE)
    if (note) out.note = note
  }
  return out.marks || out.conditions || out.projects || out.note ? out : null
}

/** A socket's message, checked, or null for one the room does not take. */
export function readClientMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (typeof raw !== 'string') return null
  let x: unknown
  try {
    x = JSON.parse(raw)
  } catch {
    return null
  }
  if (x === null || typeof x !== 'object') return null
  const m = x as Record<string, unknown>
  switch (m.type) {
    case 'name':
      return typeof m.name === 'string' ? { type: 'name', name: m.name.slice(0, MAX_NAME) } : null
    case 'fear':
      return int(m.fear, 0, MAX_FEAR) ? { type: 'fear', fear: m.fear } : null
    case 'countdowns': {
      if (!Array.isArray(m.countdowns) || m.countdowns.length > MAX_COUNTDOWNS) return null
      const list = m.countdowns.map(countdown)
      return list.every((c) => c !== null) ? { type: 'countdowns', countdowns: list } : null
    }
    case 'rules': {
      const rules = readRules(m.rules)
      return new TextEncoder().encode(JSON.stringify(rules)).length <= MAX_RULES_BYTES
        ? { type: 'rules', rules }
        : null
    }
    case 'character': {
      const c = character(m.character)
      return c === undefined ? null : { type: 'character', character: c }
    }
    case 'suggest':
      return suggest(m)
    case 'resolve':
      return typeof m.id === 'string' && m.id.length <= 80 ? { type: 'resolve', id: m.id } : null
    case 'session':
      return { type: 'session' }
    default:
      return null
  }
}
