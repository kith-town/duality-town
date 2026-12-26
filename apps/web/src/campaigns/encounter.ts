/**
 * Encounter maths from the SRD's "Building Balanced Encounters" (SRD 2.0 p.94):
 * start with (3 × PCs in combat) + 2 Battle Points, adjust, then spend points
 * on adversaries by type. Pure functions, so the builder and the tests agree.
 */

export type AdversaryType =
  | 'Bruiser'
  | 'Horde'
  | 'Leader'
  | 'Minion'
  | 'Ranged'
  | 'Skulk'
  | 'Social'
  | 'Solo'
  | 'Standard'
  | 'Support'

/** What one adversary of each type costs. Minions are bought by the group. */
export const BP_COST: Record<AdversaryType, number> = {
  Minion: 1,
  Social: 1,
  Support: 1,
  Horde: 2,
  Ranged: 2,
  Skulk: 2,
  Standard: 2,
  Leader: 3,
  Bruiser: 4,
  Solo: 5
}

/** Types whose absence earns +1 Battle Point. */
export const HEAVY: AdversaryType[] = ['Bruiser', 'Horde', 'Leader', 'Solo']

export const LIGHT = 'No Bruisers, Hordes, Leaders or Solos'

/** The adjustments the GM chooses; the rest follow from the roster. */
export type Choices = {
  /** −1 for an easier or shorter fight, +2 for a harder or longer one. */
  pace: 'easier' | 'standard' | 'harder'
  /** −2 for +1d4 (or a static +2) on all adversaries' damage rolls. */
  damageBoost: boolean
}

export type Line = { slug: string; count: number }
export type Pick = { slug: string; type: AdversaryType; tier: number; count: number }

export type Adjustment = {
  key: string
  label: string
  value: number
  /** Set by the roster, not chosen. */
  auto: boolean
}

/** The tier a level belongs to: 1, 2–4, 5–7, 8–10. */
export function tierOf(level: number): number {
  if (level <= 1) return 1
  if (level <= 4) return 2
  if (level <= 7) return 3
  return 4
}

/** Points one roster line costs. A group of Minions is as many as there are PCs. */
export function lineCost(type: AdversaryType, count: number, partySize: number): number {
  if (count <= 0) return 0
  if (type === 'Minion') return Math.ceil(count / Math.max(1, partySize))
  return BP_COST[type] * count
}

export function adjustments(picks: Pick[], partyTier: number, choices: Choices): Adjustment[] {
  const out: Adjustment[] = []
  const solos = picks.filter(p => p.type === 'Solo').reduce((n, p) => n + p.count, 0)
  if (choices.pace === 'easier')
    out.push({ key: 'easier', label: 'Easier or shorter fight', value: -1, auto: false })
  if (choices.pace === 'harder')
    out.push({ key: 'harder', label: 'Harder or longer fight', value: 2, auto: false })
  if (choices.damageBoost)
    out.push({ key: 'damage', label: '+1d4 to adversary damage', value: -2, auto: false })
  if (solos >= 2) out.push({ key: 'solos', label: 'Two or more Solos', value: -2, auto: true })
  if (picks.some(p => p.count > 0 && p.tier < partyTier))
    out.push({ key: 'lower', label: 'An adversary from a lower tier', value: 1, auto: true })
  if (!picks.some(p => p.count > 0 && HEAVY.includes(p.type)))
    out.push({
      key: 'light',
      label: LIGHT,
      value: 1,
      auto: true
    })
  return out
}

export type Budget = {
  base: number
  adjustments: Adjustment[]
  total: number
  spent: number
  left: number
  /** Lines for the hover working: "14 base", "+2 harder", … */
  working: string[]
}

export function budget(
  partySize: number,
  partyTier: number,
  picks: Pick[],
  choices: Choices
): Budget {
  const base = 3 * partySize + 2
  const adj = adjustments(picks, partyTier, choices)
  const total = base + adj.reduce((n, a) => n + a.value, 0)
  const spent = picks.reduce((n, p) => n + lineCost(p.type, p.count, partySize), 0)
  return {
    base,
    adjustments: adj,
    total,
    spent,
    left: total - spent,
    working: [
      `${base} for ${partySize} PCs (3 × ${partySize} + 2)`,
      ...adj.map(a => `${a.value < 0 ? '−' : '+'}${Math.abs(a.value)} ${a.label.toLowerCase()}`)
    ]
  }
}

/** The most Fear the GM holds. */
export const MAX_FEAR = 12

/** The SRD's guidance on Fear to spend by how much a scene matters (SRD 2.0 p.88). */
export const INTENSITY = [
  { key: 'incidental', label: 'Incidental', fear: '0–1' },
  { key: 'minor', label: 'Minor', fear: '1–3' },
  { key: 'standard', label: 'Standard', fear: '2–4' },
  { key: 'major', label: 'Major', fear: '4–8' },
  { key: 'climactic', label: 'Climactic', fear: '6–12' }
] as const
export type Intensity = (typeof INTENSITY)[number]['key']

/* ---- Countdowns (SRD 2.0 p.91) ---- */

export type CountdownKind = 'standard' | 'progress' | 'consequence' | 'long-term'
export type RollResult = 'crit' | 'hope' | 'fear' | 'fail-hope' | 'fail-fear'

export const ROLL_RESULTS: { key: RollResult; label: string }[] = [
  { key: 'crit', label: 'Critical' },
  { key: 'hope', label: 'Success with Hope' },
  { key: 'fear', label: 'Success with Fear' },
  { key: 'fail-hope', label: 'Failure with Hope' },
  { key: 'fail-fear', label: 'Failure with Fear' }
]

/** How far a dynamic countdown ticks for a roll result. */
export function dynamicTicks(kind: 'progress' | 'consequence', r: RollResult): number {
  const progress: Record<RollResult, number> = {
    crit: 3,
    hope: 2,
    fear: 1,
    'fail-hope': 0,
    'fail-fear': 0
  }
  const consequence: Record<RollResult, number> = {
    crit: 0,
    hope: 0,
    fear: 1,
    'fail-hope': 2,
    'fail-fear': 3
  }
  return (kind === 'progress' ? progress : consequence)[r]
}

export type Countdown = {
  id: string
  name: string
  kind: CountdownKind
  start: number
  value: number
  loop: boolean
  /** Times it has reached 0. */
  triggered: number
}

/** Tick a countdown down; at 0 it triggers, and a loop starts again. */
export function tick(c: Countdown, by = 1): Countdown {
  if (by <= 0) return c
  const next = c.value - by
  if (next > 0) return { ...c, value: next }
  return { ...c, value: c.loop ? c.start : 0, triggered: c.triggered + 1 }
}

/** Whether a tick can be put back: a loop at its start may have just come round. */
export const canUntick = (c: {
  value: number
  start: number
  loop?: boolean
  triggered?: number
}): boolean => c.value < c.start || (c.loop === true && (c.triggered ?? 0) > 0)

/** Put one back, for a tick that should not have been; from the trigger that takes the trigger back too. */
export function untick(c: Countdown): Countdown {
  if (!canUntick(c)) return c
  const back = { ...c, triggered: Math.max(0, c.triggered - 1) }
  if (c.value >= c.start) return { ...back, value: 1 }
  return c.value === 0 ? { ...back, value: 1 } : { ...c, value: c.value + 1 }
}
