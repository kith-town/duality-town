/** The level up's steps, and the half-made level kept in the tab between visits. */

import type { Dispatch, SetStateAction } from 'react'
import { cap } from '../lib/words'
import { type Advancement, type Character, type Derived, TRAITS } from './character'
import { type Draft, emptyLevelUp } from './leveling'
import { stanceOf } from './stances'
import { signed } from './stats'
import { TRAINING, type Training } from './wilds'

export type Step = 'achievement' | 'advancements' | 'card' | 'review'

export const STEP_LABELS: Record<Step, string> = {
  achievement: 'Achievement',
  advancements: 'Advancements',
  card: 'Domain card',
  review: 'Review'
}

/** What each step works on: the half-made level, and the sheet as it is and as it will be. */
export type LevelProps = {
  c: Character
  draft: Draft
  now: Derived
  after: Derived
  setDraft: Dispatch<SetStateAction<Draft>>
}

/** The draft with a change to one of its advancements. */
export const withAdvancement = (x: Draft, i: number, patch: Partial<Advancement>): Draft => ({
  ...x,
  advancements: x.advancements.map((a, j) => (j === i ? { ...a, ...patch } : a))
})

/** Which step a problem from `levelUpProblems` is fixed on. */
export const stepOf = (problem: string): Step =>
  problem === 'Name your new Experience'
    ? 'achievement'
    : problem !== 'You hold your Mastery card' && /card|exchange/i.test(problem)
      ? 'card'
      : 'advancements'

export function restoreDraft(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (saved && Array.isArray(saved.advancements))
      return {
        advancements: saved.advancements.filter((a: unknown) => a && typeof a === 'object'),
        card: typeof saved.card === 'string' ? saved.card : null,
        ...(typeof saved.experience === 'string' ? { experience: saved.experience } : {}),
        ...(typeof saved.exchange?.out === 'string'
          ? {
              exchange: {
                out: saved.exchange.out,
                in: typeof saved.exchange.in === 'string' ? saved.exchange.in : null
              }
            }
          : {}),
        ...(Array.isArray(saved.aside)
          ? { aside: saved.aside.filter((s: unknown) => typeof s === 'string') }
          : {}),
        ...(Array.isArray(saved.training)
          ? { training: saved.training.filter((t: Training) => t && t.option in TRAINING) }
          : {}),
        ...(Array.isArray(saved.stances)
          ? { stances: saved.stances.filter((s: string) => stanceOf(s)) }
          : {})
      }
  } catch {
    // A draft that cannot be read is a draft that was never made.
  }
  return emptyLevelUp()
}

/** Whether the draft under `key` has choices in it: opening the page alone stores an empty one. */
export function isUnfinishedLevel(key: string): boolean {
  const draft = restoreDraft(key)
  return (
    draft.advancements.length > 0 ||
    draft.card !== null ||
    Boolean(draft.experience || draft.training?.length || draft.stances?.length)
  )
}

export function restoreStep(key: string): Step {
  try {
    const saved = sessionStorage.getItem(key)
    if (saved && saved in STEP_LABELS) return saved as Step
  } catch {
    // No storage: start at the first step.
  }
  return 'achievement'
}

type Row = [name: string, was: string | number, will: string | number]
/** What was not on the sheet before this level. */
const NEW = '–'

/** Every number and card the level changes, as it was and as it will be, for the Review step. */
export function changeRows(now: Derived, after: Derived, draft: Draft): Row[] {
  const extraCards = draft.advancements.filter(a => a.kind === 'card').map(a => a.card)
  const rows: Row[] = [
    ['Tier', now.tier, after.tier],
    ['Proficiency', now.proficiency, after.proficiency],
    ['Major threshold', now.major.value, after.major.value],
    ['Severe threshold', now.severe.value, after.severe.value],
    ['Evasion', now.evasion?.value ?? 0, after.evasion?.value ?? 0],
    ['Hit Points', now.hp?.value ?? 0, after.hp?.value ?? 0],
    ['Stress', now.stress.value, after.stress.value],
    ...TRAITS.map(
      (t): Row => [cap(t), signed(now.traits[t]?.value ?? 0), signed(after.traits[t]?.value ?? 0)]
    ),
    ...after.experiences.map((e): Row => {
      const was = now.experiences.find(x => x.index === e.index)
      return [e.name, was ? signed(was.value) : NEW, signed(e.value)]
    }),
    ...after.subclassCards
      .slice(now.subclassCards.length)
      .map((s): Row => [`${s.stage} card`, NEW, 'Gained']),
    ...(draft.training ?? []).map(
      (t): Row => [`Companion: ${TRAINING[t.option].name}`, NEW, 'Trained']
    ),
    ...(draft.stances ?? []).map((s): Row => [`${stanceOf(s)?.name ?? s} stance`, NEW, 'Learned']),
    ...[...after.loadout, ...after.vault]
      .filter(k => k.slug === draft.card || extraCards.includes(k.slug))
      .map((k): Row => [k.name, NEW, `Level ${k.level} ${cap(k.domain)}`])
  ]
  return rows.filter(([, was, will]) => was !== will)
}
