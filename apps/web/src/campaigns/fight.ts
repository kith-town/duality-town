/**
 * A fight: who is on the table, how a changed roster reaches it without losing
 * a mark, and what an adversary's attack deals right now. The screen that ran
 * one is away for now (Jrvs, December 2026); the marks a campaign holds are kept.
 */
import { parseDamage, rollDamage } from '../builder/rolls'
import type { Campaign, Combatant, Encounter } from './campaign'
import { type Adversary, findAdversary } from './data'
import type { Pick } from './encounter'

export function picksOf(c: Campaign, e: Encounter): (Pick & { a: Adversary })[] {
  return e.roster.flatMap(l => {
    const a = findAdversary(l.slug, c.homebrew)
    return a ? [{ slug: l.slug, type: a.type, tier: a.tier, count: l.count, a }] : []
  })
}

const fresh = (slug: string, key: string, size = 1): Combatant => ({
  key,
  slug,
  hp: 0,
  stress: 0,
  size
})

const numberOf = (t: Combatant) => Number(t.key.split('-').pop()) || 0
const touched = (t: Combatant) =>
  t.hp + t.stress + (t.tokens ?? 0) + (t.conditions?.length ?? 0) + (t.note ? 1 : 0)

/**
 * The table for the encounter's roster: one combatant per adversary, Minions as
 * groups. Whoever is already on it keeps their marks; a smaller count takes the
 * least marked off first.
 */
export function setTable(c: Campaign, e: Encounter, now: Combatant[] = []): Combatant[] {
  return picksOf(c, e).flatMap(p => {
    // Homebrew can turn into a Minion, or stop being one: those marks mean something else.
    const here = now.filter(
      t => t.slug === p.slug && t.key.endsWith('-g') === (p.type === 'Minion')
    )
    if (p.type === 'Minion') {
      const group = here[0] ?? fresh(p.slug, `${p.slug}-g`)
      const stress = (p.a.stress ?? 0) * p.count
      return [
        {
          ...group,
          size: p.count,
          hp: Math.min(group.hp, p.count),
          stress: Math.min(group.stress, stress)
        }
      ]
    }
    const leave = new Set(
      [...here]
        .sort((x, y) => touched(x) - touched(y) || numberOf(y) - numberOf(x))
        .slice(0, Math.max(0, here.length - p.count))
        .map(t => t.key)
    )
    const stay = here.filter(t => !leave.has(t.key))
    const last = Math.max(0, ...here.map(numberOf))
    const more = Array.from({ length: Math.max(0, p.count - here.length) }, (_, i) =>
      fresh(p.slug, `${p.slug}-${last + i + 1}`)
    )
    return [...stay, ...more]
  })
}

/** The encounter with `count` of an adversary, on the roster and, once it has begun, on the table. */
export function withCount(c: Campaign, e: Encounter, slug: string, count: number): Encounter {
  const roster =
    count <= 0
      ? e.roster.filter(l => l.slug !== slug)
      : e.roster.some(l => l.slug === slug)
        ? e.roster.map(l => (l.slug === slug ? { ...l, count } : l))
        : [...e.roster, { slug, count }]
  const next = { ...e, roster }
  return e.table.length ? { ...next, table: setTable(c, next, e.table) } : next
}

/** One more of an adversary: Minions come in groups the size of the party. */
export function withOneMore(c: Campaign, e: Encounter, a: Adversary): Encounter {
  const now = e.roster.find(l => l.slug === a.slug)?.count ?? 0
  return withCount(c, e, a.slug, now + (a.type === 'Minion' ? e.partySize : 1))
}

/** The Hit Points on the track: a Minion group's is its Minions. */
export const hpOf = (a: Adversary, t: Combatant): number =>
  a.type === 'Minion' ? t.size : (a.hp ?? 0)
/** The Stress on the track: each Minion in a group has its own. */
export const stressOf = (a: Adversary, t: Combatant): number =>
  (a.stress ?? 0) * (a.type === 'Minion' ? t.size : 1)
export function isDown(a: Adversary | undefined, t: Combatant): boolean {
  const max = a ? hpOf(a, t) : 0
  return max > 0 && t.hp >= max
}

/** What a feature's name carries in brackets: "Horde (1d4+1)", "Minion (5)", "Relentless (2)". */
export function inBrackets(a: Adversary, feature: string): string | null {
  for (const f of a.features) {
    const m = f.name.match(/^(.+?)\s*\((.+)\)$/)
    if (m?.[1]?.toLowerCase() === feature.toLowerCase()) return m[2] ?? null
  }
  return null
}

/** What a hit marks, from the least damage up: `from` is what the damage has to reach. */
export function hitBands(a: Adversary): { from: number | null; hp: number }[] {
  const { major, severe } = a.thresholds
  return [
    { from: null, hp: 1 },
    ...(major === null ? [] : [{ from: major, hp: 2 }]),
    ...(severe === null ? [] : [{ from: severe, hp: 3 }])
  ]
}

/** What a hit does to a group of Minions, which have no thresholds. */
export function minionLine(a: Adversary): string {
  const each = inBrackets(a, 'Minion')
  return `Any damage defeats one${each ? `, each ${each} defeats another` : ''}.`
}

/** What the standard attack deals now: less for a Horde at half its Hit Points, more in a harder fight. */
export function attackDamage(a: Adversary, t: Combatant, boost: boolean) {
  const less = a.hp && t.hp * 2 >= a.hp ? inBrackets(a, 'Horde') : null
  const base = (less ?? a.attack.damage).trim()
  return { dice: boost && base ? `${base}+1d4` : base, halved: !!less }
}

/** The type line's extras, which the GM needs with the card shut: "Minion (5)", "Relentless (2)". */
export function typeLine(a: Adversary): string {
  const minion = a.type === 'Minion' ? inBrackets(a, 'Minion') : null
  const relentless = inBrackets(a, 'Relentless')
  return [
    `${a.homebrew ? 'Homebrew ' : ''}${a.type}${minion ? ` (${minion})` : ''}${a.hordeHp ? ` (${a.hordeHp}/HP)` : ''}`,
    relentless && `Relentless (${relentless})`
  ]
    .filter(Boolean)
    .join(', ')
}

const whole = (text: string) => {
  const m = text.trim().replace(/[−–]/g, '-')
  return /^[+-]?\d+$/.test(m) ? Number(m) : null
}

/** Whether a stat block's number can be played: a whole number, or dice. */
export const playable = (text: string): boolean =>
  whole(text) !== null || parseDamage(text) !== null

/** Damage as the GM rolls it: dice, or the flat number a Minion deals. */
export function rollAttackDamage(dice: string, critical: boolean) {
  const flat = whole(dice)
  if (flat !== null) return { rolled: [], flat, critical: 0, total: Math.max(0, flat) }
  const r = rollDamage(dice, critical)
  return r && { ...r, total: Math.max(0, r.total) }
}

/** An attack modifier as it falls now: "+2" is always 2, "+2d4" is rolled. */
export function rollModifier(text: string): number {
  return whole(text) ?? rollDamage(text, false)?.total ?? 0
}
