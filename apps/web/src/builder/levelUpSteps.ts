/** The level up's steps, and the half-made level kept in the tab between visits. */

import { type Derived, TRAITS } from './character'
import { type Draft, emptyLevelUp } from './leveling'
import { cap } from './marks'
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

/** Every number and card the level changes, as it was and as it will be, for the Review step. */
export function changeRows(
  now: Derived,
  after: Derived,
  draft: Draft
): [string, string | number, string | number][] {
  const level = now.level
  const extraCards = draft.advancements.filter(a => a.kind === 'card').map(a => a.card)
  return [
    ['Level', level, level + 1],
    ['Tier', now.tier, after.tier],
    ['Proficiency', now.proficiency, after.proficiency],
    ['Major threshold', now.major.value, after.major.value],
    ['Severe threshold', now.severe.value, after.severe.value],
    ['Evasion', now.evasion?.value ?? 0, after.evasion?.value ?? 0],
    ['Hit Point slots', now.hp?.value ?? 0, after.hp?.value ?? 0],
    ['Stress slots', now.stress.value, after.stress.value],
    ...TRAITS.map(
      t =>
        [cap(t), signed(now.traits[t]?.value ?? 0), signed(after.traits[t]?.value ?? 0)] as [
          string,
          string,
          string
        ]
    ),
    ...after.experiences.map(e => {
      const was = now.experiences.find(x => x.index === e.index)
      return [e.name, was ? signed(was.value) : 'new', signed(e.value)] as [string, string, string]
    }),
    ...after.subclassCards
      .slice(now.subclassCards.length)
      .map(s => [`${s.stage} card`, 'none', 'gained'] as [string, string, string]),
    ...(draft.training ?? []).map(
      t => [`Companion: ${TRAINING[t.option].name}`, 'new', 'trained'] as [string, string, string]
    ),
    ...(draft.stances ?? []).map(
      s => [`${stanceOf(s)?.name ?? s} stance`, 'new', 'learned'] as [string, string, string]
    ),
    ...[...after.loadout, ...after.vault]
      .filter(k => k.slug === draft.card || extraCards.includes(k.slug))
      .map(k => [k.name, 'new', `${cap(k.domain)} ${k.level}`] as [string, string, string])
  ]
}
