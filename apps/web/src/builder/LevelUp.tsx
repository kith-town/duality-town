/**
 * Levelling up (SRD 2.0 p.53), in the two halves of the sheet it changes. The dark one has the
 * numbers as they will be, and the steps with what was chosen on each; the light one has the step
 * you are on, in the SRD's order: tier achievement, two advancements, the level's domain card, then
 * a review that confirms it. Nothing is saved until then.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { navigate } from '../lib/router'
import { ADVANCEMENTS } from './advancements'
import { type Character, derive, isAchievementLevel, levelOf, MAX_LEVEL, tierOf } from './character'
import { find } from './data'
import { Halves } from './Halves'
import { DomainCardStep } from './LevelCards'
import { Advancements } from './LevelPicks'
import { LevelReview } from './LevelReview'
import { LevelSide } from './LevelSide'
import { applyLevelUp, type Draft, levelHand, levelUpProblems, picksUsed } from './leveling'
import {
  type LevelProps,
  restoreDraft,
  restoreStep,
  STEP_LABELS,
  type Step,
  stepOf
} from './levelUpSteps'
import { Seal } from './Seal'
import { href, updateCharacter } from './store'
import { useStep } from './useStep'

export default function LevelUp({ c }: { c: Character }) {
  const draftKey = `duality.levelup.${c.id}.${c.levels.length}`
  const [draft, setDraft] = useState<Draft>(() => restoreDraft(draftKey))
  const [step, setStep] = useState<Step>(() => restoreStep(`${draftKey}.step`))
  const [cardLevel, setCardLevel] = useState(() => find.card(draft.card)?.level ?? null)
  const row = useRef<HTMLElement>(null)
  const moved = useStep(row, step)
  // A reload or a look at the sheet keeps the half-made level; closing the tab drops it.
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(draft))
      sessionStorage.setItem(`${draftKey}.step`, step)
    } catch {
      // Storage can be full or off; the draft then lives only on this page.
    }
  }, [draftKey, draft, step])
  const level = levelOf(c)
  const next = level + 1
  const now = derive(c)

  if (level >= MAX_LEVEL)
    return (
      <Halves className="wz lvl" side={<LevelSide c={c} now={now} after={now} />}>
        <Seal level={level} tier={now.tier} />
        <section className="light-in lvl-top">
          <h2>The highest level</h2>
          <p>
            {c.name || 'This character'} is level {MAX_LEVEL}. There is no level after it.
          </p>
          <a className="btn" href={href.sheet(c.id)}>
            Open the sheet
          </a>
        </section>
      </Halves>
    )

  const { after, down } = levelHand(c, draft)
  const problems = levelUpProblems(c, draft)
  const steps: Step[] = [
    ...(isAchievementLevel(next) ? (['achievement'] as const) : []),
    'advancements',
    'card',
    'review'
  ]
  const shown = steps.includes(step) ? step : (steps[0] as Step)
  const at = steps.indexOf(shown)
  const before = steps[at - 1]
  const then = steps[at + 1]
  /** What a step still needs: the review, all of it. */
  const left = (s: Step) => (s === 'review' ? problems : problems.filter(p => stepOf(p) === s))
  const chosen: Record<Step, string[]> = {
    achievement: [draft.experience?.trim() ?? ''],
    advancements: draft.advancements.map(a => ADVANCEMENTS[a.kind].label),
    card: [draft.card, ...draft.advancements.map(a => a.card)].map(
      s => find.card(s ?? null)?.name ?? ''
    ),
    review: []
  }
  const confirm = () => {
    updateCharacter(c.id, x => applyLevelUp(x, { ...draft, aside: down }))
    try {
      sessionStorage.removeItem(draftKey)
      sessionStorage.removeItem(`${draftKey}.step`)
    } catch {
      // Nothing to clear.
    }
    navigate(href.sheet(c.id))
  }
  const props: LevelProps = { c, draft, now, after, setDraft }

  const side = (
    <LevelSide c={c} now={now} after={after} to={next}>
      <nav className="wz-rail" aria-label="Level up steps" ref={row}>
        <ol>
          {steps.map((s, i) => {
            const done = s !== 'review' && !left(s).length
            return (
              <li key={s} data-done={done || undefined}>
                <span className="wz-rail-n">
                  {i + 1}
                  {done && <span className="sr-only"> done</span>}
                </span>
                <button
                  type="button"
                  aria-current={shown === s ? 'step' : undefined}
                  onClick={() => setStep(s)}
                >
                  <span>{STEP_LABELS[s]}</span>{' '}
                  <span className="wz-rail-sum">{chosen[s].filter(Boolean).join(', ')}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
    </LevelSide>
  )

  return (
    <Halves className="wz lvl" side={side}>
      <Seal level={next} was={level} tier={after.tier} />
      <section className="wz-main" aria-label={STEP_LABELS[shown]}>
        <div className="light-in">
          <Head key={shown} step={shown} next={next} moved={moved}>
            {shown === 'advancements' && (
              <span className="wz-count">
                <b className="num">{Math.min(2, picksUsed(draft))}</b> of 2 chosen
              </span>
            )}
          </Head>
          <div key={`${shown} step`} className="wz-scroll">
            {shown === 'achievement' && (
              <label className="exp-input">
                <span className="num">+2</span>
                <input
                  value={draft.experience ?? ''}
                  placeholder="New Experience"
                  aria-label="New Experience"
                  maxLength={60}
                  onChange={e => setDraft(x => ({ ...x, experience: e.target.value }))}
                />
              </label>
            )}
            {shown === 'advancements' && <Advancements {...props} />}
            {shown === 'card' && (
              <DomainCardStep {...props} picked={cardLevel} setPicked={setCardLevel} />
            )}
            {shown === 'review' && <LevelReview {...props} problems={problems} go={setStep} />}
          </div>
        </div>
        <div className="wz-foot lvl-foot">
          <nav className="wz-nav" aria-label="Steps">
            {before ? (
              <button type="button" className="btn ghost" onClick={() => setStep(before)}>
                <span>
                  ‹
                  <span className="short" aria-hidden="true">
                    {' '}
                    Back
                  </span>
                  <span className="long"> {STEP_LABELS[before]}</span>
                </span>
              </button>
            ) : (
              <a className="btn ghost" href={href.sheet(c.id)}>
                Cancel
              </a>
            )}
            <p className="wz-left">
              {then
                ? left(shown)[0]
                : problems.length
                  ? `${problems.length} to do`
                  : `Ready for level ${next}`}
            </p>
            {then ? (
              <button
                type="button"
                className={left(shown).length ? 'btn ghost' : 'btn'}
                onClick={() => setStep(then)}
              >
                {STEP_LABELS[then]}&nbsp;›
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={problems.length > 0}
                onClick={confirm}
              >
                Confirm level {next}
              </button>
            )}
          </nav>
        </div>
      </section>
    </Halves>
  )
}

/** A step's name and what it asks. One moved to takes the focus. */
function Head({
  step,
  next,
  moved,
  children
}: {
  step: Step
  next: number
  moved: boolean
  children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (moved) heading.current?.focus({ preventScroll: true })
  }, [moved])
  const rule: Record<Step, string> = {
    achievement: `At level ${next} you gain a new Experience at +2 and +1 Proficiency: your weapon rolls one more damage die.${
      next > 2 ? ' The marks on your traits clear, so you can raise them again.' : ''
    }`,
    advancements:
      'Choose two, from your tier or a lower one. Each dot is a time you can take it, and a filled one is spent.',
    card: `Choose one of level ${next} or lower, from your class’s domains.`,
    review: 'Nothing changes on the sheet until you confirm.'
  }
  return (
    <header className="wz-head">
      <h2 ref={heading} tabIndex={-1}>
        {step === 'achievement' ? `Tier ${tierOf(next)} achievement` : STEP_LABELS[step]}
      </h2>
      {children && <div className="wz-tools">{children}</div>}
      <p>{rule[step]}</p>
    </header>
  )
}
