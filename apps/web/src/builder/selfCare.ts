/** What a character uses on themselves: potions, and Hope features that clear their own marks. */
import type { Character, Item, Play } from './character'
import { CONSUMABLES } from './data'

export type Potion = { dice: string; clears: 'hp' | 'stress' }

/** The potion an inventory line names, by the SRD's own text: "Clear 1d4+1 HP". */
export function potionOf(name: string): Potion | null {
  const asked = name.trim().toLowerCase()
  const text = CONSUMABLES.find(x => x.name.toLowerCase() === asked)?.text
  const m = text?.match(/^Clear (\d+d\d+(?:\+\d+)?) (HP|Stress)\.$/)
  return m ? { dice: m[1] as string, clears: m[2] === 'HP' ? 'hp' : 'stress' } : null
}

/** The bag with one fewer of an item: the line goes with its last one. */
export const withoutOne = (items: Item[], at: number): Item[] =>
  items.flatMap((x, i) => (i !== at ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))

/**
 * The marks a Hope feature clears on the character who uses it: "Spend 3 Hope to
 * clear 2 Armor Slots." Empty when it does something the sheet does not track.
 */
export function hopeGain(text: string, play: Play): Partial<Play> {
  const m = text.replace(/\*/g, '').match(/to clear (\d+) (Armor Slots|Stress)\.$/)
  if (!m) return {}
  const key = m[2] === 'Stress' ? 'stress' : 'armor'
  return { [key]: Math.max(0, play[key] - Number(m[1])) }
}

/** Where Won’t Stay Dead keeps the Hit Points it has marked for good (SRD p.45). */
export const LOST_HP = 'transformation:Won’t Stay Dead'

/**
 * Marks as the sheet takes them: the last Hit Point drops a Druid out of Beastform
 * (SRD p.14) and a Martial Artist out of a stance (p.13). */
export const asMarked = (play: Play, marks: Partial<Play>, hpMax: number): Partial<Play> =>
  marks.hp !== undefined && marks.hp >= hpMax
    ? {
        ...marks,
        ...(play.beastform ? { beastform: null, beastBase: null, beastTrait: null } : {}),
        ...(play.stance ? { stance: null } : {})
      }
    : marks

type Part = { label: string; value: number }
/** What the Hit Points add up from, less the slots a Reanimated has marked for good. */
export function withLostSlots(
  c: Pick<Character, 'transformation' | 'play'>,
  parts: Part[],
  /** The most slots a character can have: what is lost comes off that. */
  most: number
): Part[] {
  const total = Math.max(
    0,
    parts.reduce((n, p) => n + p.value, 0)
  )
  const lost = c.transformation === 'reanimated' ? (c.play.counters?.[LOST_HP] ?? 0) : 0
  if (!lost) return parts
  const over = Math.max(0, total - most)
  return [...parts, { label: 'marked for good', value: -Math.min(lost + over, total) }]
}

/**
 * What the sheet counts, less a transformation's own (the slots a Reanimated marked for good,
 * Wolf Form), or with those of another copy: they go with the transformation.
 */
export function countersWith(counters: Play['counters'] = {}, from: Play['counters'] = {}) {
  const own = ([k]: [string, number]) => k.startsWith('transformation:')
  return Object.fromEntries([
    ...Object.entries(counters).filter(x => !own(x)),
    ...Object.entries(from).filter(own)
  ])
}

/** Hit Point slots before any were marked for good: what the most a character can have limits. */
export const ownSlots = (c: Pick<Character, 'transformation' | 'play'>, now: number) =>
  now + (c.transformation === 'reanimated' ? (c.play.counters?.[LOST_HP] ?? 0) : 0)

/** The death move made at the last Hit Point: its result, or Risk It All's dice still to settle. */
export type DeathMove = {
  line?: string
  hope?: number
  fear?: number
  /** It changed the sheet: Undo takes it back, and another move is a new one. */
  final?: boolean
}

/** A death move lasts while the last Hit Point is marked: the next time asks for a new one. */
export const deathKept = (play: Play, hpMax: number): DeathMove | null =>
  play.hp >= hpMax ? (play.death ?? null) : null
