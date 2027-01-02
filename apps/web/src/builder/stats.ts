/**
 * The arithmetic under the derived sheet: a number kept with the parts it was
 * added up from, dice notation, and the flat bonuses gear and features state.
 */

import { TRAITS, type Trait } from './character'
import { entitiesIn } from './circles'
import type { Weapon } from './data'
import { GEAR_MOD } from './gearText'

export type Part = { label: string; value: number }
export type Stat = { value: number; parts: Part[] }

/** A number and what makes it up. One with a `max` counts slots, so it is never below `min`. */
export function stat(parts: Part[], max?: number, min = 0): Stat {
  const kept = parts.filter((p, i) => i === 0 || p.value !== 0)
  const value = sum(kept)
  return { value: max === undefined ? value : Math.max(min, Math.min(max, value)), parts: kept }
}
const sum = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0)

/** "12 Rogue, +1 Flexible, −1 Heavy" for a tooltip. */
export function explain(s: Stat): string {
  return s.parts
    .map((p, i) => `${i === 0 ? p.value : signed(p.value)} ${p.label}`)
    .join(', ')
    .trim()
}

export function signed(n: number): string {
  return n < 0 ? `−${-n}` : `+${n}`
}

/** "d8+1" with 1 more is "d8+2"; "d10" is "d10+1". */
export function addFlat(dice: string, n: number): string {
  if (!n) return dice
  const m = dice.match(/^(.*?)([+−-])(\d+)$/)
  const flat = m ? (m[2] === '+' ? 1 : -1) * Number(m[3]) + n : n
  const head = m ? (m[1] ?? '') : dice
  return flat === 0 ? head : `${head}${flat < 0 ? '−' : '+'}${Math.abs(flat)}`
}

/** "d8+1" at Proficiency 2 is "2d8+1": Proficiency multiplies the dice, not the flat bonus. */
export function damageRoll(dice: string, proficiency: number): string {
  return dice.replace(/(?<!\d)d(\d+)/g, `${proficiency}d$1`)
}

/** How a damage is worked out: "2d8+3" is "Proficiency × d8 + 3". */
export function damageFormula(damage: string): string {
  const [, dice = damage, sign, flat] =
    damage.replace(/\d+(?=d\d)/g, '').match(/^(.*?)(?:([+−-])(\d+))?$/) ?? []
  const counted = dice.includes('+') ? `(${dice.replaceAll('+', ' + ')})` : dice
  return `Proficiency × ${counted}${flat ? ` ${sign} ${flat}` : ''}`
}

export type Target = 'evasion' | 'armor' | 'thresholds' | 'severe' | 'attack' | Trait
const TARGETS: Record<string, Target> = {
  Evasion: 'evasion',
  'Armor Score': 'armor',
  'damage thresholds': 'thresholds',
  'attack rolls': 'attack',
  Agility: 'agility',
  Strength: 'strength',
  Finesse: 'finesse',
  Instinct: 'instinct',
  Presence: 'presence',
  Knowledge: 'knowledge'
}

/** The flat bonuses a weapon or armor feature states, such as "+2 to Armor Score; −1 to Evasion". */
export function gearMods(
  feature: { name: string; text: string } | null
): { target: Target; value: number; label: string }[] {
  if (!feature) return []
  return [...feature.text.matchAll(GEAR_MOD)].flatMap(m => {
    const value = (m[1] === '+' ? 1 : -1) * Number(m[2])
    const targets: Target[] =
      m[3] === 'all character traits and Evasion'
        ? [...TRAITS, 'evasion']
        : m[3] === 'Severe damage threshold'
          ? ['severe']
          : [TARGETS[m[3] ?? '']].filter((t): t is Target => !!t)
    return targets.map(target => ({ target, value, label: feature.name }))
  })
}

/**
 * Features that change a number on the sheet for good, by the feature's name.
 * Ancestry features are keyed by name because Mixed Ancestry takes them one at a time.
 */
export type Bonus = Partial<
  Record<'evasion' | 'armor' | 'major' | 'severe' | 'hp' | 'stress', number>
>
export const ANCESTRY_BONUS: Record<string, Bonus> = {
  Stoneskin: { armor: 1, major: 1, severe: 1 },
  Endurance: { hp: 1 },
  'High Stamina': { stress: 1 },
  Nimble: { evasion: 1 }
}
/** Subclass features, on any of the three cards, by name. */
const SUBCLASS_BONUS: Record<string, Bonus> = {
  Rugged: { severe: 3 },
  Unwavering: { major: 1, severe: 1 },
  Unrelenting: { major: 2, severe: 2 },
  Undaunted: { major: 3, severe: 3 },
  'At Ease': { stress: 1 },
  Battlemage: { hp: 1 },
  'Fleeting Shadow': { evasion: 1 },
  Ascendant: { severe: 4 }
}
/** What a subclass feature adds now: Ghostly Protectors, in The Void's playtest, needs a Ghost. */
export const subclassBonus = (
  name: string,
  counters: Record<string, number> | undefined
): Bonus | undefined =>
  name === 'Ghostly Protectors'
    ? entitiesIn(counters, 'Ghosts')
      ? { evasion: 1 }
      : undefined
    : SUBCLASS_BONUS[name]
/** Bare Bones (Valor 1): base thresholds while unarmored, by tier. */
export const BARE_BONES = [
  { major: 9, severe: 19 },
  { major: 11, severe: 24 },
  { major: 13, severe: 31 },
  { major: 15, severe: 38 }
]

export type SheetWeapon = {
  name: string
  slug: string | null
  trait: string
  range: string
  damage: string
  type: string
  /** For a weapon that deals either type: its damage as magic, when that differs. */
  magic?: string
  burden: string
  tier: number
  feature: { name: string; text: string } | null
  /** Flat bonus to attack rolls from the weapon's own feature. */
  attackBonus: number
  /** The dice as printed on the weapon, before Proficiency. */
  dice: string
  /** Features of the other weapon that change this one, such as Paired. */
  notes: { name: string; text: string }[]
  page?: number
}

export function sheetWeapon(w: Weapon | undefined, proficiency: number): SheetWeapon | undefined {
  if (!w) return undefined
  return {
    name: w.name,
    slug: w.slug,
    trait: w.trait,
    range: w.range,
    damage: damageRoll(w.damage.dice, proficiency),
    dice: w.damage.dice,
    type: w.damage.type,
    burden: w.burden,
    tier: w.tier,
    feature: w.feature,
    attackBonus: gearMods(w.feature)
      .filter(m => m.target === 'attack')
      .reduce((n, m) => n + m.value, 0),
    notes: [],
    page: w.source.page || undefined
  }
}
