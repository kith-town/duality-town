/**
 * Bonuses a player sets by hand, for what the sheet can't know: a GM's boon, a homebrew item, a
 * spell that lasts the scene. Each is a line in the number's working, by the reason given for it.
 */
import { type Character, derive, type Play } from './character'
import { asMarked } from './selfCare'
import type { Bonus } from './stats'

export const HAND_STATS = {
  agility: 'Agility',
  strength: 'Strength',
  finesse: 'Finesse',
  instinct: 'Instinct',
  presence: 'Presence',
  knowledge: 'Knowledge',
  evasion: 'Evasion',
  armor: 'Armor Score',
  major: 'Major threshold',
  severe: 'Severe threshold',
  hp: 'Hit Point slots',
  stress: 'Stress slots'
} as const
export type HandStat = keyof typeof HAND_STATS
type HandTrait = Exclude<HandStat, keyof Bonus>

export type HandBonus = { id: string; stat: HandStat; value: number; why: string }

/** How many a player can add. Two devices' lists can meet above it. */
export const MAX_BONUSES = 20
export const MAX_BONUS = 20
export const MAX_WHY = 60

const isStat = (x: unknown): x is HandStat => typeof x === 'string' && Object.hasOwn(HAND_STATS, x)
const TRAIT_STATS: HandStat[] = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge'
]
const isTrait = (x: HandStat): x is HandTrait => TRAIT_STATS.includes(x)

/** Bonuses from an older or imported save: whole numbers for stats the sheet has. */
export function cleanBonuses(x: unknown): HandBonus[] {
  if (!Array.isArray(x)) return []
  return x.flatMap(b => {
    const value = Math.max(-MAX_BONUS, Math.min(MAX_BONUS, Math.round(Number(b?.value))))
    if (typeof b?.id !== 'string' || !isStat(b.stat) || !value) return []
    const why = String(b.why ?? '')
    return [{ id: b.id.slice(0, 40), stat: b.stat, value, why: why.trim().slice(0, MAX_WHY) }]
  })
}

type Holder = { play: { bonuses?: HandBonus[] } }
const label = (b: HandBonus) => b.why || 'set by hand'

/** Those to a number other than a trait, as a feature's bonus is. */
export const handBonuses = (c: Holder): { label: string; bonus: Bonus }[] =>
  (c.play.bonuses ?? []).flatMap(b =>
    isTrait(b.stat) ? [] : [{ label: label(b), bonus: { [b.stat]: b.value } }]
  )

/** Those to a trait, as an item's bonus is. */
export const handTraits = (c: Holder): { trait: HandTrait; name: string; value: number }[] =>
  (c.play.bonuses ?? []).flatMap(b =>
    isTrait(b.stat) ? [{ trait: b.stat, name: label(b), value: b.value }] : []
  )

/**
 * The marks for a new list of bonuses. A slot lost can make the marks reach the last Hit Point,
 * which ends a Beastform or a stance as marking it would. Marks with no slot left are let go when it
 * saves (`clampPlay`), as for any slot lost, and Undo brings them back.
 */
export function bonusMarks(c: Character, bonuses: HandBonus[]): Partial<Play> {
  const slots = (x: Character) => derive(x).hp?.value ?? 0
  const now = slots({ ...c, play: { ...c.play, bonuses } })
  const fell = c.play.hp < slots(c) && c.play.hp >= now
  const { hp: _, ...ended } = fell ? asMarked(c.play, { hp: now }, now) : {}
  return { ...ended, bonuses }
}
