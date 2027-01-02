/**
 * What a live table's room and its sockets say to each other (docs/adr/004-live-table.md).
 * Shared by the room (`src/server/table/`) and the browser (`src/table/`), so
 * neither side guesses the other's shapes.
 *
 * The room answers every change with one `table` snapshot to every socket: a
 * table holds a GM and a handful of players, so the whole state is a few
 * kilobytes and a diff protocol would buy nothing.
 */
import { type Countdown, MAX_FEAR } from '../campaigns/encounter'
import { type Rules, readRules } from '../campaigns/rulesets'
import type { LevelUp } from './levelUp'

/** The subprotocol a table socket speaks; the room refuses a socket without it. */
export const TABLE_PROTOCOL = 'duality-table.v1'

/** Sent by the browser to keep a socket open; the room answers `PONG` without waking. */
export const PING = 'ping'
export const PONG = 'pong'

/** Close codes the browser acts on (4000 to 4999 are an application's own). */
export const CLOSED = {
  /** The GM closed the table, or it is hidden with its Kith.town campaign: stop reconnecting. */
  tableClosed: 4001,
  /** This player was removed from the table: stop reconnecting. */
  removed: 4002
} as const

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
}

/** Characters of a roll's detail the room keeps. */
const MAX_DETAIL = 500

export const ROLL_TONES = ['hope', 'fear', 'critical', 'damage'] as const
export type RollTone = (typeof ROLL_TONES)[number]

/** A roll a player made on their sheet, in the words the sheet shows it in. */
export type RollSaid = {
  /** The character who rolled. */
  who: string
  /** "Agility", "Longsword damage". */
  label: string
  /** "14 with Fear", "9 physical". */
  result: string
  detail: string
  tone: RollTone
  /** The Fear it gives the GM, who adds it with one press; 0 once they have. */
  fear: number
}
export type TableRoll = RollSaid & {
  id: string
  at: number
  /** The player it is for, by their name now. Missing for one made before the room kept whose it was. */
  player?: string
  /** The GM made it, while that player was out. */
  byGm?: true
}
/** Whether a player is out of the session being played, as the GM is told on their sheet. */
export type Absence = {
  out: boolean
  /** The campaign isn't on Kith.town, so its GM says who is. */
  byHand: boolean
}
/** How many rolls the room keeps: years of them, for most campaigns. */
export const MAX_ROLLS = 5000
/** How many the room sends at once: the newest with every snapshot, and the older ones a page at a time. */
export const ROLLS_PAGE = 30
/** Rolls newest first (`GET /api/tables/<id>/rolls/?before=<roll id>`), and whether there are older ones. */
export type RollPage = { rolls: TableRoll[]; more: boolean }

/** Where the site asks its Discord bot to post a roll (`discord-bot`'s relay), and what it sends. */
export const POST_ROLL_PATH = '/relay/post-roll'
/** `game`: the campaign's name, where its channel is another's too. `byGm`: as in `TableRoll`. */
export type PostRollRequest = { channelId: string; roll: RollSaid; game?: string; byGm?: true }

/**
 * The stop sign while it is up, as one socket sees it. The table never learns
 * who pressed it; only the GM's own screen is given the name (`by`).
 */
export type StopNow = {
  at: number
  /** Whether this account pressed it. */
  mine: boolean
  /** Whether this account may take it down: the GM, or whoever alone pressed it. */
  mayLift: boolean
  /** Who pressed it, for the GM alone, the GM left out. */
  by?: string
}

/** What a press of the stop sign came to (`POST /api/tables/<id>/stop/`). */
export type StopPressed = {
  /** The table's open screens show it, since then (`StopNow.at`); `null` if they don't. */
  at: number | null
  /** Its Discord has the alert. */
  posted: boolean
  /** Discord never said whether the alert went up. */
  unconfirmed: boolean
  /** Not there yet: Kith.town keeps trying, for half an hour. */
  trying: boolean
}

/** The room as every socket sees it. */
export type TableSnapshot = {
  type: 'table'
  id: string
  /** The campaign's name, as the GM keeps it. */
  name: string
  /** Kith.town keeps the campaign, so its name changes there first. */
  linked?: true
  fear: number
  countdowns: Countdown[]
  /** The optional rules the campaign plays by (`campaigns/rulesets.ts`). */
  rules: Rules
  gm: { accountId: string; name: string }
  seats: Seat[]
  /** Always empty: a page opened before January 2027 reads it, and breaks without it. */
  suggestions: never[]
  /** The latest rolls, newest first. Missing from a room not yet on this version. */
  rolls?: TableRoll[]
  /** There are older ones to read. */
  moreRolls?: true
  /**
   * How many sessions the GM has started here. A player's sheet that sees it
   * rise starts a new session itself (`builder/sessions.ts`).
   */
  session: number
  /** The level each character is to reach, since the GM leveled up the party. */
  levelUp?: LevelUp
  /** The stop sign, while it is up. A room not yet restarted sends none. */
  stop?: StopNow | null
  /** The last pause to be over, by when it went up (`StopNow.at`); 0 for none. */
  stopOver?: number
  /** The account this socket belongs to, and its role. */
  you: { accountId: string; role: Role }
}

/**
 * What a socket may send. The GM sets the table; a player sets only their own character and
 * shares rolls. A GM's edit of a player's sheet goes to the player's account (`server/gmSheets.ts`).
 */
export type ClientMessage =
  | { type: 'name'; name: string }
  | { type: 'fear'; fear: number }
  | { type: 'countdowns'; countdowns: Countdown[] }
  | { type: 'rules'; rules: Rules }
  | { type: 'character'; character: unknown | null }
  /** `id` is the browser's own, which it looks for in the next snapshot. */
  | { type: 'roll'; id: string; roll: RollSaid }
  /** The GM adds the Fear a player's roll gave them. */
  | { type: 'took'; id: string }
  /** The GM starts a new session for the whole table. */
  | { type: 'session' }
  /** The GM levels up the party, or takes that back. */
  | { type: 'level-up'; off?: true }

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
    triggered: c.triggered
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

/** A roll as it was sent, checked and cut to length: null when a part is missing or wrong. */
export function rollSaid(x: unknown): RollSaid | null {
  if (x === null || typeof x !== 'object') return null
  const r = x as Record<string, unknown>
  const { who, label, result, detail, fear } = r
  if (typeof who !== 'string' || typeof label !== 'string') return null
  if (typeof result !== 'string' || typeof detail !== 'string') return null
  const tone = ROLL_TONES.find(t => t === r.tone)
  // A Tag Team Roll with Fear gives one for each of the two.
  if (!tone || !int(fear, 0, 2)) return null
  return {
    who: who.slice(0, MAX_NAME),
    label: label.slice(0, MAX_NAME),
    result: result.slice(0, MAX_NAME),
    detail: detail.slice(0, MAX_DETAIL),
    tone,
    fear
  }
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
      return list.every(c => c !== null) ? { type: 'countdowns', countdowns: list } : null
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
    case 'roll': {
      const said = rollSaid(m.roll)
      if (!said || typeof m.id !== 'string' || !m.id || m.id.length > 80) return null
      return { type: 'roll', id: m.id, roll: said }
    }
    case 'took':
      return typeof m.id === 'string' && m.id.length <= 80 ? { type: 'took', id: m.id } : null
    case 'session':
      return { type: 'session' }
    case 'level-up':
      return { type: 'level-up', ...(m.off === true ? { off: true } : {}) }
    default:
      return null
  }
}

/** A live table as an account that runs it or sits at it lists it. */
export type TableInfo = {
  id: string
  name: string
  role: 'gm' | 'player'
  gmName: string
  /** The GM's own: which campaign the table is for, and its invite, unless Kith.town has none for it now. */
  campaignId?: string
  invite?: string
  /** Players Kith.town has on it who have not signed in here yet, so they have no seat. */
  waiting?: { person: string; name: string }[]
  /** A player's: its GM's campaign, so that page's address, shared by the GM or Kith.town, finds theirs. */
  playing?: string
  /** The Kith table it is linked to (docs/adr/006-kith-managed-tables.md), when it is. */
  kithCampaignId?: string
}

/** An invite as its page shows it, before a seat is taken. */
export type Invited = { name: string; gmName: string; joined: boolean }
