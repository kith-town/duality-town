/**
 * Rests and what refreshes at them (SRD 2.0 p.52).
 *
 * A rest is a short or a long one, with up to two downtime moves each. At its
 * end, features with a number of uses "per rest" come back; a long rest also
 * brings back those "per long rest". Uses "per session" come back when the
 * player says a new session has started. After three short rests in a row the
 * next rest is a long one.
 */
import type { RollResult } from '../campaigns/encounter'
import { type CounterChange, contextOf, countersAfter } from './abilities'
import { type Character, castWith, type Derived, type Play } from './character'
import { endAtRest, favorOf, type Pool, payTribute, slayerOf, trainSlayer } from './classPools'
import { heldFeatures, vaultedCards } from './party'
import { advance, isDone, type Project, progressFor } from './projects'

export type Rest = 'short' | 'long'
export type Limit = 'rest' | 'long' | 'session'

export type Use = {
  kind: Limit
  label: string
  /** The label names which of several uses this is, so it still shows once spent. */
  named?: boolean
}

/** The limits a feature's text names, in order: "Once per rest", "3 times per long rest". */
export function limitsIn(text: string): Use[] {
  const found = text.matchAll(
    /\b(once|twice|\w+ times?)?\s*per (short rest|long rest|rest|session)\b/gi
  )
  return [...found].map(m => {
    const what = (m[2] ?? '').toLowerCase()
    const label = `${m[1] ?? ''} per ${what}`.trim()
    return {
      kind: what === 'long rest' ? 'long' : what === 'session' ? 'session' : 'rest',
      label: label.charAt(0).toUpperCase() + label.slice(1)
    }
  })
}

const SONGS = ['Relaxing Song', 'Epic Song', 'Heartbreaking Song']

/** Features with more uses than their words give a limit for, one mark each (SRD 2.0). */
const SEVERAL: Record<string, Use[]> = {
  // Troubadour (p.10): each song once per long rest, then twice with Virtuoso.
  'Gifted Performer': SONGS.map(label => ({ kind: 'long', label, named: true })),
  Virtuoso: SONGS.map(s => ({ kind: 'long', label: `${s} again`, named: true })),
  // Syndicate (p.24): Contacts Everywhere keeps its own mark; this makes it three.
  'Reliable Backup': ['Second contact', 'Third contact'].map(label => ({
    kind: 'session',
    label,
    named: true
  })),
  // Call of the Brave (p.28): the dice tray spends this same mark (`tagTeam` in party.ts).
  Camaraderie: [{ kind: 'session', label: 'Extra Tag Team Roll', named: true }]
}

/** A feature's uses to mark. `owner` ends with its name: "subclass:Foundation:Gifted Performer". */
export const usesOf = (owner: string, text: string): Use[] =>
  SEVERAL[owner.slice(owner.lastIndexOf(':') + 1)] ?? limitsIn(text)

/** A spent use is stored as "<limit>:<what it belongs to>#<which limit in its text>". */
export const useKey = (kind: Limit, owner: string, index: number) => `${kind}:${owner}#${index}`

/** The uses still spent after a rest or at a new session. */
export function refreshed(used: string[], at: Rest | 'session'): string[] {
  const back: Limit[] = at === 'session' ? ['session'] : at === 'long' ? ['rest', 'long'] : ['rest']
  return used.filter(k => !back.some(kind => k.startsWith(`${kind}:`)))
}

export const SHORT_RESTS_IN_A_ROW = 3

export type MoveId =
  'wounds' | 'stress' | 'armor' | 'prepare' | 'project' | 'martial' | 'tribute' | 'shape' | 'skin'

export const MOVES: Record<
  MoveId,
  { short: string | null; long: string; clears?: 'hp' | 'stress' | 'armor'; ally?: boolean }
> = {
  wounds: { short: 'Tend to Wounds', long: 'Tend to All Wounds', clears: 'hp', ally: true },
  stress: { short: 'Clear Stress', long: 'Clear All Stress', clears: 'stress' },
  armor: { short: 'Repair Armor', long: 'Repair All Armor', clears: 'armor', ally: true },
  prepare: { short: 'Prepare', long: 'Prepare' },
  project: { short: null, long: 'Work on a Project' },
  // Call of the Slayer (SRD p.28): the whole party may take it while the Slayer is in it.
  martial: { short: 'Martial Preparation', long: 'Martial Preparation' },
  // Warlock (SRD p.26) and Shapeshifter (p.45): a move of their own.
  tribute: { short: 'Pay Tribute', long: 'Pay Tribute' },
  shape: { short: 'Change Shape', long: 'Change Shape' },
  skin: { short: 'Only Skin Deep', long: 'Only Skin Deep' }
}

/** The moves only some characters have. */
export type OwnMoves = { martial?: boolean; tribute?: boolean; shape?: boolean }

/** The moves a rest offers: Martial Preparation when someone in the party holds it, and the character's own. */
export function movesFor(rest: Rest, own: OwnMoves = {}): MoveId[] {
  const has: Partial<Record<MoveId, boolean>> = {
    martial: !!own.martial,
    tribute: !!own.tribute,
    shape: !!own.shape,
    skin: !!own.shape
  }
  return (Object.keys(MOVES) as MoveId[]).filter(
    id => (rest === 'long' || MOVES[id].short) && has[id] !== false
  )
}

export const moveName = (id: MoveId, rest: Rest) =>
  rest === 'long' ? MOVES[id].long : (MOVES[id].short ?? MOVES[id].long)

export const NOUN = { hp: 'Hit Points', stress: 'Stress', armor: 'Armor Slots' } as const

/** What a move does, before it is rolled: "Clear 1d4+2 Hit Points". */
export function moveGain(id: MoveId, rest: Rest, tier: number): string {
  const m = MOVES[id]
  if (m.clears)
    return rest === 'long' ? `Clear all ${NOUN[m.clears]}` : `Clear 1d4+${tier} ${NOUN[m.clears]}`
  if (id === 'prepare')
    return 'Describe how you prepare yourself for the path ahead, then gain a Hope. If you choose to Prepare with one or more members of your party, you each gain 2 Hope.'
  if (id === 'martial')
    return 'Describe how you instruct and train with your party. You and each ally who chooses this downtime move gain a d6 Slayer Die.'
  if (id === 'tribute')
    return 'You can use a downtime move to show tribute to your patron. Describe how and gain Favor equal to your Spellcast trait.'
  if (id === 'shape')
    return 'During a rest, you can use a downtime move to swap your current ancestry with another. When you do, describe how your appearance changes.'
  if (id === 'skin')
    return 'You can use a downtime move to choose a different feature from that ancestry.'
  return 'Each time a PC makes the Work on a Project move, they either advance their project’s countdown automatically or make an action roll to advance it (GM’s choice).'
}

export type Choice = {
  move: MoveId
  /** Tend to Wounds or Repair Armor spent on someone else: nothing changes here. */
  ally?: boolean
  /** Prepare with one or more of the party: 2 Hope. */
  together?: boolean
  /** Work on a Project: the project worked on, by id. */
  project?: string
  /** A project the move starts, its countdown as the GM set it. */
  fresh?: Project
  /** Work on a Project, when the GM asks for an action roll: how it came out. */
  result?: RollResult
}

/** Whether a chosen move still lacks what it needs before the rest can be taken. */
export function unready(c: Choice, projects: Project[]): string | null {
  if (c.move !== 'project') return null
  const p = c.fresh ?? projects.find(x => x.id === c.project)
  if (!p) return 'Pick the project you work on'
  if (c.fresh && !c.fresh.name.trim()) return 'Name the new project'
  if (!c.fresh && isDone(p)) return 'That project is done'
  if (p.roll && !c.result) return 'Say how the action roll came out'
  return null
}

export const MOVES_PER_REST = 2

/** What a rest needs to know of the sheet. */
export type RestSheet = {
  tier: number
  hopeMax: number
  /** A companion's Stress slots; 0 without one. */
  companionSlots: number
  /** A Vampire: a long rest removes a Feed token (p.45). */
  feeds?: boolean
  /** Tokens the rest clears or places again (`countersAfter`). */
  counters?: CounterChange
  /** What the rest ends as it starts: Wild Surge, Wolf Form. */
  ended?: { patch: Partial<Play>; lines: string[] }
  /** A Warlock's Favor, and the Spellcast trait a tribute gains. */
  favor?: (Pool & { trait: number }) | null
  /** The Slayer's pool, or the dice Martial Preparation gave. */
  slayer?: Pool | null
}

export function restSheet(c: Character, d: Derived, rest: Rest): RestSheet {
  const ended = endAtRest(c, d)
  const x = contextOf(d)
  const favor = favorOf(c, d)
  const cast = castWith(d, null)
  return {
    tier: d.tier,
    hopeMax: d.hopeMax,
    companionSlots: d.companion?.stressSlots ?? 0,
    feeds: d.transformation?.slug === 'vampire',
    counters: countersAfter(
      rest,
      heldFeatures(d),
      vaultedCards(d),
      ended.patch.counters ?? c.play.counters ?? {},
      x
    ),
    ended,
    favor: favor && { ...favor, trait: (cast && x.traits[cast]) || 0 },
    slayer: slayerOf(c, d)
  }
}

/**
 * Take the rest: the marks it clears, the uses it brings back, and each thing
 * that happened as a line to read out. `d4` rolls one four-sided die.
 */
export function takeRest(
  play: Play,
  sheet: RestSheet,
  rest: Rest,
  choices: Choice[],
  d4: () => number
): { patch: Partial<Play>; lines: string[] } {
  const { tier, hopeMax } = sheet
  const { hp, stress } = { ...play, ...sheet.ended?.patch }
  const now = { hp, stress, armor: play.armor, hope: play.hope }
  const lines: string[] = [...(sheet.ended?.lines ?? [])]
  const before = play.counters ?? {}
  let counters = sheet.counters?.counters ?? before
  const held = () => ({ ...play, counters })
  let projects = play.projects ?? []
  let companion = Math.min(play.companionStress ?? 0, sheet.companionSlots)
  // A companion who marked their last Stress comes back at a long rest with one cleared (p.22).
  if (rest === 'long' && sheet.companionSlots > 0 && companion >= sheet.companionSlots) {
    companion -= 1
    lines.push('Your companion returns with 1 Stress cleared')
  }
  /** Stress you clear on yourself with a downtime move, they clear too (p.22). */
  const share = (cleared: number) => {
    const theirs = Math.min(cleared, companion)
    companion -= theirs
    if (theirs) lines.push(`Your companion clears ${theirs} Stress with you`)
  }
  for (const c of choices.slice(0, MOVES_PER_REST)) {
    const m = MOVES[c.move]
    const name = moveName(c.move, rest)
    if (m.clears) {
      const noun = NOUN[m.clears]
      if (rest === 'long') {
        if (c.ally) lines.push(`${name}: an ally clears all ${noun}`)
        else {
          lines.push(`${name}: cleared all ${noun} (${now[m.clears]})`)
          if (m.clears === 'stress') share(now.stress)
          now[m.clears] = 0
        }
        continue
      }
      const die = d4()
      const amount = die + tier
      if (c.ally) lines.push(`${name}: rolled ${die} + ${tier}, an ally clears ${amount} ${noun}`)
      else {
        const cleared = Math.min(amount, now[m.clears])
        now[m.clears] -= cleared
        lines.push(`${name}: rolled ${die} + ${tier}, cleared ${cleared} ${noun}`)
        if (m.clears === 'stress') share(cleared)
      }
    } else if (c.move === 'prepare') {
      const gain = c.together ? 2 : 1
      const got = Math.min(gain, hopeMax - now.hope)
      now.hope += got
      lines.push(
        `${name}${c.together ? ' together' : ''}: gained ${got} Hope${got < gain ? ' (Hope is full)' : ''}`
      )
    } else if (c.move === 'martial') {
      const { patch, full } = trainSlayer(held(), sheet.slayer ?? null)
      counters = patch.counters ?? counters
      lines.push(
        full
          ? `${name}: your Slayer Dice are full, so no die was gained`
          : `${name}: gained a d6 Slayer Die, to add to an attack or damage roll`
      )
    } else if (c.move === 'tribute') {
      if (!sheet.favor) continue
      const { patch, gained } = payTribute(held(), sheet.favor, sheet.favor.trait)
      counters = patch.counters ?? counters
      lines.push(`${name}: gained ${gained} Favor`)
    } else if (c.move === 'shape' || c.move === 'skin') {
      lines.push(
        c.move === 'shape'
          ? `${name}: pick the new ancestry with Change shape, on the Ancestry cards`
          : `${name}: press Use it instead, above the Ancestry cards`
      )
    } else {
      if (c.fresh && !projects.some(p => p.id === c.fresh?.id)) projects = [...projects, c.fresh]
      const p = projects.find(x => x.id === (c.fresh?.id ?? c.project))
      if (!p) {
        lines.push(`${name}: no project picked`)
        continue
      }
      const by = Math.min(progressFor(p, c.result), p.value)
      const next = advance(p, by)
      projects = projects.map(x => (x.id === p.id ? next : x))
      const started = c.fresh ? ' (started)' : ''
      lines.push(
        by === 0
          ? `${name}: ${p.name}${started}, no progress (${next.value} of ${next.start} left)`
          : isDone(next)
            ? `${name}: ${p.name}${started} advanced ${by}, and it is done`
            : `${name}: ${p.name}${started} advanced ${by} (${next.value} of ${next.start} left)`
      )
    }
  }
  const feed = play.feed ?? 0
  const fed = rest === 'long' && sheet.feeds && feed > 0
  if (fed) lines.push(`Feed: removed a token (${feed - 1} left)`)
  if (sheet.counters) lines.push(...sheet.counters.lines)
  const used = refreshed(play.used ?? [], rest)
  const back = (play.used ?? []).length - used.length
  if (back) lines.push(`${back} limited ${back === 1 ? 'use' : 'uses'} refreshed`)
  return {
    patch: {
      ...now,
      used,
      shortRests: rest === 'short' ? (play.shortRests ?? 0) + 1 : 0,
      companionStress: companion,
      ...(sheet.ended?.patch.stance === null ? { stance: null } : {}),
      ...(sheet.ended?.patch.picks ? { picks: sheet.ended.patch.picks } : {}),
      ...(fed ? { feed: feed - 1 } : {}),
      ...(Object.keys({ ...before, ...counters }).some(k => before[k] !== counters[k])
        ? { counters }
        : {}),
      ...(projects !== (play.projects ?? []) ? { projects } : {})
    },
    lines
  }
}

/** What the GM gets from the rest (p.52), to say at the table. */
export const consequence = (rest: Rest) =>
  rest === 'short'
    ? 'On a short rest, the GM gains 1d4 Fear.'
    : 'On a long rest, the GM gains Fear equal to 1d4 + the number of PCs, and they can advance a long-term countdown of their choice.'
