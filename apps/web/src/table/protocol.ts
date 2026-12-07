/**
 * What a live table's room and its sockets say to each other (docs/adr/004-live-table.md).
 * Shared by the room (`src/server/table/`) and the browser (`src/table/`), so
 * neither side guesses the other's shapes.
 *
 * The room answers every change with one `table` snapshot to every socket: a
 * table holds a GM and a handful of players, so the whole state is a few
 * kilobytes and a diff protocol would buy nothing.
 */
import type { Countdown } from '../campaigns/encounter'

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

/** The room as every socket sees it. */
export type TableSnapshot = {
  type: 'table'
  id: string
  /** The campaign's name, as the GM keeps it. */
  name: string
  fear: number
  countdowns: Countdown[]
  gm: { accountId: string; name: string; online: boolean }
  seats: Seat[]
  /** The account this socket belongs to, and its role. */
  you: { accountId: string; role: Role }
}

/** What a socket may send. The GM sets the table; a player sets only their own character. */
export type ClientMessage =
  | { type: 'name'; name: string }
  | { type: 'fear'; fear: number }
  | { type: 'countdowns'; countdowns: Countdown[] }
  | { type: 'character'; character: unknown | null }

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
    case 'character': {
      const c = character(m.character)
      return c === undefined ? null : { type: 'character', character: c }
    }
    default:
      return null
  }
}
