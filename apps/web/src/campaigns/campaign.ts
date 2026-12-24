/**
 * A campaign as the GM keeps it: the party, Fear, countdowns, encounters,
 * NPCs, a session log and notes. Saved in this browser for now; Discord
 * sign-in and D1 will carry the same shape to an account.
 */
import type { Choices, Countdown, Intensity, Line } from './encounter'
import { cleanHomebrew, emptyHomebrew, type Homebrew } from './homebrew'
import { emptyRules, type Rules, readRules } from './rulesets'

export type PartyMember = {
  id: string
  name: string
  level: number
  /** A character from the Builder in this browser, read live for name, level and stats. */
  characterId: string | null
  /**
   * A player at the campaign's live table (`src/table/`), by account: their
   * character is read live from the table. Name and level are kept as last seen.
   */
  seat?: string
}

/** One adversary on the table while an encounter runs. */
export type Combatant = {
  key: string
  slug: string
  /** Hit Points marked; for a Minion group, Minions defeated. */
  hp: number
  stress: number
  /** Minions in the group, or 1. */
  size: number
  /** What the GM keeps on it: conditions, tokens its features place, a note. */
  conditions?: string[]
  tokens?: number
  note?: string
}

export type Encounter = {
  id: string
  name: string
  /** PCs in this fight, which can differ from the whole party. */
  partySize: number
  tier: number
  choices: Choices
  roster: Line[]
  environment: string | null
  intensity: Intensity
  notes: string
  status: 'planned' | 'running' | 'done'
  /** Set when the encounter starts. */
  table: Combatant[]
}

export type Npc = {
  id: string
  name: string
  description: string
  motive: string
  difficulty: number | null
}

export type Session = {
  id: string
  number: number
  date: string
  title: string
  notes: string
  /** The day "Start session" started it: one only written in the log has none. */
  started?: string
}

export type Campaign = {
  version: 1
  id: string
  name: string
  pitch: string
  /** Used when no party member is linked to a level. */
  partyLevel: number
  party: PartyMember[]
  fear: number
  countdowns: Countdown[]
  encounters: Encounter[]
  npcs: Npc[]
  sessions: Session[]
  notes: string
  /** The GM's own adversaries and environments, private to this campaign (`homebrew.ts`). */
  homebrew: Homebrew
  /** The optional rules it plays by, SRD and the GM's own (`rulesets.ts`). */
  rules: Rules
  createdAt: number
  updatedAt: number
}

export const MAX_FEAR = 12

export const uid = () => crypto.randomUUID().slice(0, 8)

export function newCampaign(id: string): Campaign {
  const now = Date.now()
  return {
    version: 1,
    id,
    name: '',
    pitch: '',
    partyLevel: 1,
    party: [],
    fear: 0,
    countdowns: [],
    encounters: [],
    npcs: [],
    sessions: [],
    notes: '',
    homebrew: emptyHomebrew(),
    rules: emptyRules(),
    createdAt: now,
    updatedAt: now
  }
}

export function newEncounter(partySize: number, tier: number, n: number): Encounter {
  return {
    id: uid(),
    name: `Encounter ${n}`,
    partySize: Math.max(1, partySize),
    tier,
    choices: { pace: 'standard', damageBoost: false },
    roster: [],
    environment: null,
    intensity: 'standard',
    notes: '',
    status: 'planned',
    table: []
  }
}

export function newCountdown(name: string, start: number, kind: Countdown['kind']): Countdown {
  return { id: uid(), name, kind, start, value: start, loop: false, triggered: 0 }
}

const blankNpc = { name: '', description: '', motive: '', difficulty: null }
const blankSession = { date: '', title: '', notes: '' }

/** Fill in fields an older save lacks. */
export function upgrade(c: Campaign): Campaign {
  return {
    ...newCampaign(c.id),
    ...c,
    npcs: (c.npcs ?? []).map(n => ({ ...blankNpc, ...n })),
    sessions: (c.sessions ?? []).map(s => ({ ...blankSession, ...s })),
    homebrew: cleanHomebrew(c.homebrew),
    rules: readRules(c.rules)
  }
}

export const clampFear = (n: number) => Math.max(0, Math.min(MAX_FEAR, n))

/**
 * Fear the GM gains when the party rests (SRD 2.0 p.52) or the story jumps
 * ahead (p.184): 1d4 on a short rest, 1d4 + the number of PCs on a long rest,
 * 1d6 per PC across extended downtime.
 */
export type Downtime = 'short' | 'long' | 'extended'

/** `name` is for a button in a row of them, under "Rests". */
export const DOWNTIME: { key: Downtime; name: string; label: string }[] = [
  { key: 'short', name: 'Short', label: 'Short rest' },
  { key: 'long', name: 'Long', label: 'Long rest' },
  { key: 'extended', name: 'Extended', label: 'Extended downtime' }
]

/** The dice the GM rolls for Fear, as notation: "1d4", "1d4+4", "4d6". */
export function downtimeFear(kind: Downtime, pcs: number): string {
  const n = Math.max(1, pcs)
  if (kind === 'short') return '1d4'
  if (kind === 'long') return `1d4+${n}`
  return `${n}d6`
}
