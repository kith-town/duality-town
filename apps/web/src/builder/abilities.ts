/**
 * Cards that carry several features (a class, a subclass stage, an ancestry,
 * a community, a transformation) are dealt onto the sheet as one card per
 * ability. Each ability card holds what that ability tracks: its limited uses
 * (`rests.ts`) and the counter worked out here, if it has one.
 */
import type { Feature } from 'daggerheart-reference'
import { TRAITS, type Trait } from './character'

/** One ability, with the Tip or Note printed after it folded inside. */
export type Ability = Feature & { asides: Feature[] }

/** Tips and Notes are not abilities: each belongs to the ability printed before it. */
export function abilities(list: Feature[]): Ability[] {
  const out: Ability[] = []
  for (const f of list) {
    const last = out.at(-1)
    if ((f.name === 'Tip' || f.name === 'Note') && last) last.asides.push(f)
    else out.push({ ...f, asides: [] })
  }
  return out
}

/** What an ability counts while it is used. */
export type Counter = {
  label: string
  /** The most it holds, or null where the text sets no limit the sheet can work out. */
  max: number | null
  /** The lowest value: a chosen number starts at 1. */
  min: number
  /** What it holds before the player first marks it. */
  start: number
}

export type CounterContext = {
  level: number
  /** Trait values, null for a trait not yet set. */
  traits: Partial<Record<Trait, number | null>>
  spellcast?: Trait
}

/** The most tokens the text says the card holds, from "equal to your …" or "Place N tokens". */
function tokenMax(text: string, x: CounterContext): number | null {
  const placed = text.match(/place (\d+) tokens/i)
  if (placed) return Number(placed[1])
  const equal = text.match(/tokens?[^.]*?equal to (?:your|the number of)? ?(\w+(?: trait)?)/i)
  const what = equal?.[1]?.toLowerCase() ?? ''
  if (what === 'level') return x.level
  const trait: Trait | undefined = what.startsWith('spellcast')
    ? x.spellcast
    : TRAITS.find((t) => t === what)
  if (trait) return Math.max(1, x.traits[trait] ?? 0)
  return null
}

/** The counter an ability tracks, or null. Keyed by name where the SRD gives it its own word. */
export function counterFor(f: Feature, x: CounterContext): Counter | null {
  const spell = x.spellcast ? Math.max(1, x.traits[x.spellcast] ?? 0) : null
  switch (f.name) {
    // Guardian (SRD p.19): the die's face, 0 while not Unstoppable; a d6 from level 5.
    case 'Unstoppable':
      return { label: 'Unstoppable Die', max: x.level >= 5 ? 6 : 4, min: 0, start: 0 }
    // Seraph (SRD p.25): d4s equal to the subclass's Spellcast trait, each session.
    case 'Prayer Dice':
      return { label: 'Prayer Dice', max: spell, min: 0, start: 0 }
    // Warlock: starts with 3, holds at most 6.
    case 'Favor':
      return { label: 'Favor', max: 6, min: 0, start: 3 }
    // Wizard: a number from 1 to 12.
    case 'Strange Patterns':
      return { label: 'Number', max: 12, min: 1, start: 1 }
    // Vampire's Feed keeps its own count (`play.feed`), so it is not counted here.
    case 'Feed':
      return null
  }
  // A card that puts tokens on itself; one that only spends another card's (Twin Fang) is not.
  if (/\btokens?\b/i.test(f.text) && /\b(place|gain a token|store|hold)\b/i.test(f.text))
    return { label: 'Tokens', max: tokenMax(f.text, x), min: 0, start: 0 }
  return null
}
