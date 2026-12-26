/** An encounter's roster: who is in it, and how many. */
import { parseDamage } from '../builder/rolls'
import type { Campaign, Encounter } from './campaign'
import { type Adversary, findAdversary } from './data'
import type { Pick } from './encounter'

export function picksOf(c: Campaign, e: Encounter): (Pick & { a: Adversary })[] {
  return e.roster.flatMap(l => {
    const a = findAdversary(l.slug, c.homebrew)
    return a ? [{ slug: l.slug, type: a.type, tier: a.tier, count: l.count, a }] : []
  })
}

/** The encounter with `count` of an adversary. */
export function withCount(e: Encounter, slug: string, count: number): Encounter {
  const roster =
    count <= 0
      ? e.roster.filter(l => l.slug !== slug)
      : e.roster.some(l => l.slug === slug)
        ? e.roster.map(l => (l.slug === slug ? { ...l, count } : l))
        : [...e.roster, { slug, count }]
  return { ...e, roster }
}

/** One more of an adversary: Minions come in groups the size of the party. */
export function withOneMore(e: Encounter, a: Adversary): Encounter {
  const now = e.roster.find(l => l.slug === a.slug)?.count ?? 0
  return withCount(e, a.slug, now + (a.type === 'Minion' ? e.partySize : 1))
}

/** Whether a stat block's number can be played: a whole number, or dice. */
export const playable = (text: string): boolean =>
  /^[+-]?\d+$/.test(text.trim().replace(/[−–]/g, '-')) || parseDamage(text) !== null
