/** What a character holds and what they carry beside it: the Active and Inventory Weapons (SRD p.55). */
import {
  type Character,
  derive,
  hasCombatTraining,
  levelOf,
  type Play,
  tierOf,
  UNARMED
} from './character'
import { weaponOf } from './homebrew'

/** A two-handed primary leaves no hand for a secondary, unless burden is ignored. */
export const handsFull = (c: Pick<Character, 'class' | 'levels' | 'primary' | 'homebrew'>) =>
  weaponOf(c, c.primary)?.burden === 'Two-Handed' && !hasCombatTraining(c)

export function setPrimary(c: Character, slug: string | null): Character {
  const two = handsFull({ ...c, primary: slug })
  return { ...c, primary: slug, secondary: two || slug === UNARMED ? null : c.secondary }
}

/** Inventory Weapons a character can carry besides the active ones. */
export const MAX_CARRIED = 2

export type Hands = Pick<Character, 'primary' | 'secondary' | 'carried'>
export const handsOf = (c: Hands): Hands => ({
  primary: c.primary,
  secondary: c.secondary,
  carried: c.carried
})

/**
 * The hands after a carried weapon takes its slot. What it replaces is carried in its
 * place, with the secondary a two-handed primary leaves no hand for. Or why it can't.
 */
export function swapIn(c: Character, at: number): Hands | { why: string } {
  const { carried = [], primary } = handsOf(c)
  // One stored from before the primary took both hands is not held: it is carried if there is room.
  const secondary = handsFull(c) ? null : c.secondary
  const w = weaponOf(c, carried[at] ?? null)
  if (!w) return { why: 'Not a weapon this character has' }
  if (w.tier > tierOf(levelOf(c))) return { why: `Too high a tier to equip: Tier ${w.tier}` }
  if (w.slot === 'secondary' && handsFull(c))
    return { why: 'No free hand: your primary takes both' }
  if (w.slot === 'secondary' && primary === UNARMED) return { why: 'Equip a primary weapon first' }
  const off = w.slot === 'secondary'
  const next = off ? { ...c, secondary: w.slug } : setPrimary({ ...c, secondary }, w.slug)
  // What leaves a hand: the weapon in that slot, and a secondary the primary leaves no hand for.
  const away = [off ? secondary : primary, next.secondary === null ? secondary : null].filter(
    (s): s is string => !!weaponOf(c, s)
  )
  const kept = [...carried.slice(0, at), ...away, ...carried.slice(at + 1)]
  // Two devices' weapons can come to more than two: a swap that adds none is still one for one.
  if (kept.length > Math.max(MAX_CARRIED, carried.length))
    return { why: 'No room to carry both weapons you hold' }
  const stored = secondary === c.secondary || !weaponOf(c, c.secondary) ? null : c.secondary
  if (stored && kept.length >= MAX_CARRIED)
    return { primary: next.primary, secondary: stored, carried: kept }
  return {
    primary: next.primary,
    secondary: next.secondary,
    carried: stored ? [...kept, stored] : kept
  }
}

/** A Brawler's hands with every weapon put away, to fight with none. Or why they can't be. */
export function barehanded(c: Character): Hands | { why: string } {
  const { carried = [], primary } = handsOf(c)
  const held = [primary, c.secondary].filter((s): s is string => !!weaponOf(c, s))
  if (carried.length + held.length > MAX_CARRIED)
    return { why: 'No room to carry it: put one down' }
  return { primary: UNARMED, secondary: null, carried: [...carried, ...held] }
}

/**
 * The armor marks after a swap: only as many as there are slots now, as when gear changes in
 * the Builder. The SRD has no rule for a slot marked on a shield that is put away, so the
 * toast says a mark went and the table settles it.
 */
export const armorAfter = (c: Character, hands: Hands): Partial<Play> => ({
  armor: Math.min(c.play.armor, derive({ ...c, ...hands }).armorScore.value)
})
