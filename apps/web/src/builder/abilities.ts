/**
 * Cards that carry several features (a class, a subclass stage, an ancestry,
 * a community, a transformation) are dealt onto the sheet as one card per
 * ability. Each ability card holds what that ability tracks: its limited uses
 * (`rests.ts`) and the counter worked out here, if it has one.
 */
import type { Feature } from 'daggerheart-reference'
import { castWith, type Derived, TRAITS, type Trait } from './character'
import { circleOf } from './circles'
import { GEAR_MOD } from './gearText'
import type { Held } from './party'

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

/** The most Focus a Martial Artist holds (SRD p.13). */
export const MAX_FOCUS = 6

export type CounterContext = {
  level: number
  /** Trait values, null for a trait not yet set. */
  traits: Partial<Record<Trait, number | null>>
  spellcast?: Trait
  /** Sage cards in the loadout and vault, for Fane of the Wilds. */
  sage?: number
  /** The most Slayer Dice a pool holds. */
  proficiency?: number
}

/** What the sheet's counters are worked out from. */
export const contextOf = (d: Derived): CounterContext => ({
  level: d.level,
  // Gifted adds to the rolls a trait makes, not to the trait.
  traits: Object.fromEntries(
    TRAITS.map(t => {
      const s = d.traits[t]
      return [t, s ? s.value - d.rollBonus : null]
    })
  ),
  spellcast: castWith(d, null),
  proficiency: d.proficiency,
  sage: [...d.loadout, ...d.vault].filter(k => k.domain === 'sage').length
})

/** The numbers of the sheet a feature can add to, as the sheet names them. */
const COUNTED = [
  ['evasion', 'Evasion'],
  ['armorScore', 'Armor Score'],
  ['major', 'Major'],
  ['severe', 'Severe'],
  ['hp', 'Hit Points'],
  ['stress', 'Stress']
] as const

/** Each feature the sheet's numbers hold already, and where: "Evasion", "Major and Severe". */
export function countedIn(d: Derived): Map<string, string> {
  // By a map: a bonus's label can be the player's own words.
  const at = new Map<string, string[]>()
  for (const [key, name] of COUNTED)
    for (const p of d[key]?.parts ?? []) at.set(p.label, [...(at.get(p.label) ?? []), name])
  return new Map(
    [...at].map(([feature, names]) => [feature, names.join(', ').replace(/, ([^,]+)$/, ' and $1')])
  )
}

/** A feature that is a bonus and nothing else: nothing to read at the table once it is counted. */
export const addsOnly = (text: string): boolean =>
  /^(?:You’ve [^.]*\. )?(?:You g|G)ain (?:a|an) (?:permanent |additional )?[^.]*(?:bonus|slot)[^.]*\.$/.test(
    text.trim()
  )

/** A weapon's or an armor's feature that is only numbers the sheet has counted: "−1 to Evasion". */
export function allCounted(text: string): boolean {
  const rest = text.replace(GEAR_MOD, '')
  // An attack bonus is counted for the weapon that has it, and nowhere else.
  return rest !== text && /^[;,.\s]*$/.test(rest) && !text.includes('attack rolls')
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
    : TRAITS.find(t => t === what)
  if (trait) return Math.max(/minimum (of )?1/i.test(text) ? 1 : 0, x.traits[trait] ?? 0)
  return null
}

/** Fane of the Wilds places one per Sage card, and can hold more: a critical gains one. */
const toPlace = (text: string, x: CounterContext) =>
  /number of Sage domain cards/i.test(text) ? (x.sage ?? null) : tokenMax(text, x)

/** A card that says it holds tokens has room for one, whatever its trait. */
const room = (max: number | null) => (max === null ? null : Math.max(1, max))

/** The counter an ability tracks, or null. Keyed by name where the SRD gives it its own word. */
export function counterFor(f: Feature, x: CounterContext): Counter | null {
  // Summoner, in The Void's playtest: what stands in a circle. A Fourth Circle holds one.
  const circle = circleOf(f.name)
  if (circle)
    return { label: circle.holds, max: circle.at === 'Fourth' ? 1 : x.level, min: 0, start: 0 }
  switch (f.name) {
    // Guardian (SRD p.19): the die's face, 0 while not Unstoppable; a d6 from level 5.
    case 'Unstoppable':
      return { label: 'Unstoppable Die', max: x.level >= 5 ? 6 : 4, min: 0, start: 0 }
    // Slayer (SRD p.28): as many d6s as the Proficiency.
    case 'Slayer':
      return { label: 'Slayer Dice', max: x.proficiency ?? 1, min: 0, start: 0 }
    // Martial Artist (SRD p.13): what a stance costs.
    case 'Stance Fighter':
      return { label: 'Focus', max: MAX_FOCUS, min: 0, start: 0 }
    // Dice kept on a domain card: d8s up to the level, or one die by its face, 0 while it is off.
    case 'Sigil of Retribution':
      return { label: 'd8s', max: x.level, min: 0, start: 0 }
    case 'Wild Surge':
    case 'Zone of Protection':
      return {
        label: `${f.name === 'Wild Surge' ? 'Wild Surge' : 'Zone'} Die`,
        max: 6,
        min: 0,
        start: 0
      }
    // Warlock: starts with 3, holds at most 6.
    case 'Favor':
      return { label: 'Favor', max: 6, min: 0, start: 3 }
    // Wizard: a number from 1 to 12.
    case 'Strange Patterns':
      return { label: 'Number', max: 12, min: 1, start: 1 }
    // Theurgy, in The Void's playtest.
    case 'Hallowed Hope':
      return { label: 'Hope Dice', max: 3, min: 0, start: 0 }
    // Feed keeps its own count (`play.feed`), and Prayer Dice their faces (`play.prayer`).
    case 'Feed':
    case 'Prayer Dice':
      return null
  }
  // A card that puts tokens on itself; one that only spends another card's (Twin Fang) is not.
  if (/\btokens?\b/i.test(f.text) && /\b(place|gain a token|store|hold)\b/i.test(f.text))
    return { label: 'Tokens', max: room(tokenMax(f.text, x)), min: 0, start: 0 }
  return null
}

export type CounterChange = { counters: Record<string, number>; lines: string[] }

/** When a card's own words clear its tokens, and when they place them. */
const CLEARS = {
  short:
    /when you [^.]*take a rest, clear all[^.]*tokens|clear all tokens[^.]*when you take a rest/i,
  long: /when you take a long rest, clear all[^.]*tokens|clear all tokens[^.]*when you take a long rest/i,
  session: /at the end of each session, clear all[^.]*tokens/i
}
const PLACES = {
  short: null,
  long: /after a long rest, place a number of tokens/i,
  session: /at the beginning of a session, place a number of tokens/i
}

/**
 * The counters after a rest or at a new session: a card whose text clears its
 * tokens then has none, and one whose text places them starts full again.
 */
export function countersAfter(
  at: 'short' | 'long' | 'session',
  held: Held[],
  /** Owners of the cards in the vault: their tokens clear, but none are placed on them. */
  vaulted: Held[],
  counters: Record<string, number>,
  x: CounterContext
): CounterChange {
  const next = { ...counters }
  const lines: string[] = []
  for (const { owner, name, text } of [...held, ...vaulted]) {
    const counter = counterFor({ name, text }, x)
    if (counter?.label !== 'Tokens') continue
    const now = counters[owner] ?? 0
    const aside = vaulted.some(k => k.owner === owner)
    const placed = !aside && PLACES[at]?.test(text) ? toPlace(text, x) : null
    // A long rest is a rest too.
    const clears = CLEARS[at].test(text) || (at === 'long' && CLEARS.short.test(text))
    const to = placed ?? (clears ? 0 : now)
    if (to === now) continue
    next[owner] = to
    lines.push(placed === null ? `${name}: tokens cleared` : `${name}: ${to} tokens placed`)
  }
  return { counters: next, lines }
}
