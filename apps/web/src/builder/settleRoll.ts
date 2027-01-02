/** What a Duality roll does to the sheet that made it, worked out in one step so Undo takes back all of it. */
import type { Character, Derived, Play } from './character'
import { afterAction, type Boost, focusOf, holdPool, payAll, type Strained } from './classPools'
import type { Borrowed } from './party'
import { type Duality, gains } from './rolls'

/** What the roll was made with. */
export type Stakes = {
  reaction: boolean
  /** Experiences picked, a Hope each. */
  experiences: { name: string }[]
  /** An ally's Experience, for a Hope. */
  lent: Borrowed | null
  /** A Tag Team Roll: the ally's name, its Hope, and the limited use it spends. */
  team: { name: string; cost: number; use: string | null } | null
  boosts: Boost[]
  /** How many of each boost, by key. */
  picked: Record<string, number>
  /** A Vampire's Feed token spent on a d20 Fear Die. */
  fed: boolean
  /** The roll itself costs a Focus: Focus Cannon. */
  focus?: boolean
  /** What the extra dice came to, to read out. */
  extra: string[]
}

export type Settled = {
  patch: Partial<Play>
  changes: string[]
  /** What the GM gains. */
  fear: number
  /** The Hope the roll itself gave: none when Hope was full. */
  hope: number
  /** The Stress that Hope marked, which goes with it if it is swapped. */
  strained: Strained | null
}

/** The Hope a roll spends before it is rolled. */
export const hopeCost = (s: Pick<Stakes, 'experiences' | 'lent' | 'team'>) =>
  s.experiences.length + (s.lent ? 1 : 0) + (s.team?.cost ?? 0)

export function settleRoll(c: Character, d: Derived, r: Duality, s: Stakes): Settled {
  const { reaction, experiences, lent, team } = s
  const gain = gains(r.outcome, reaction)
  const left = c.play.hope - hopeCost(s)
  const hope = Math.min(d.hopeMax, left + gain.hope)
  const used = [
    ...(c.play.used ?? []),
    ...(lent?.use ? [lent.use] : []),
    ...(team?.use ? [team.use] : [])
  ]
  let play: Play = {
    ...c.play,
    hope,
    stress: Math.max(0, c.play.stress - gain.stress),
    used,
    ...(s.fed ? { feed: Math.max(0, c.play.feed - 1) } : {})
  }
  play = { ...play, ...payAll(play, s.boosts, s.picked) }
  const focus = s.focus ? focusOf({ play }, d) : null
  if (focus) play = { ...play, ...holdPool(play, focus, focus.held - 1) }
  const after: ReturnType<typeof afterAction> = reaction
    ? { patch: {}, lines: [] }
    : afterAction(c, d, play, r.outcome, hope - left)
  play = { ...play, ...after.patch }
  const fear = r.outcome === 'fear' && !reaction ? (team ? 2 : 1) : 0
  const { hp, stress, feed, counters } = play
  return {
    patch: {
      hope,
      stress,
      ...(hp !== c.play.hp ? { hp } : {}),
      ...(play.used.length !== (c.play.used ?? []).length ? { used: play.used } : {}),
      ...(feed !== c.play.feed ? { feed } : {}),
      ...(counters !== c.play.counters ? { counters } : {})
    },
    changes: [
      ...(experiences.length
        ? [`${experiences.length} Hope spent on ${experiences.map(e => e.name).join(' and ')}`]
        : []),
      ...(lent ? [`A Hope spent on ${lent.ally}'s ${lent.name} (${lent.via})`] : []),
      ...(s.fed ? ['A Feed token spent: the Fear Die was a d20'] : []),
      ...(focus ? ['A Focus spent'] : []),
      ...(s.boosts.some(b => b.proficiency && s.picked[b.key])
        ? ['A Focus spent: +1 Proficiency for this attack']
        : []),
      ...s.extra,
      ...(team
        ? [
            `Tag Team with ${team.name}: ${team.cost} Hope spent. They roll too; choose one roll for both`
          ]
        : []),
      ...(gain.hope ? [hope > left ? 'Gained a Hope' : 'Hope is already full'] : []),
      ...(team && r.outcome !== 'fear' ? [`${team.name} gains a Hope too, on their sheet`] : []),
      ...(gain.stress && c.play.stress > 0 ? ['Cleared a Stress'] : []),
      ...after.lines,
      ...(fear ? [team ? 'The GM gains a Fear for each of you (2)' : 'The GM gains a Fear'] : []),
      ...(reaction ? ['Reaction roll: no Hope or Fear'] : [])
    ],
    fear,
    hope: Math.max(0, hope - left),
    strained: after.strained ?? null
  }
}
