/**
 * Levelling up, as its own flow (SRD 2.0 p.53), inside the sheet's own frame:
 * the same band with the character's name and portrait, the same two stat
 * rows, so it reads as the sheet levelling up rather than a page apart. The
 * stat rows show the numbers as they will be, each change marked; the band's
 * pages give way to the steps, in the SRD's order: tier achievement, two
 * advancements, the level's domain card, then a review that confirms it.
 * Nothing is saved until then.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { navigate } from '../lib/router'
import {
  ADVANCEMENTS,
  type Advancement,
  type Character,
  derive,
  isAchievementLevel,
  levelOf,
  MAX_LEVEL,
  TRAITS,
  tierOf
} from './character'
import { SetAside } from './DeckMoves'
import { find } from './data'
import { LevelGains, StillToChoose } from './LevelGains'
import { Frame } from './LevelUpFrame'
import {
  advancementOptions,
  applyLevelUp,
  cardAllowed,
  cardPool,
  type Draft,
  exchangeable,
  exchangePool,
  keptPicks,
  levelHand,
  levelUpProblems,
  lockedTraits,
  picksUsed,
  undoLevel
} from './leveling'
import {
  changeRows,
  restoreDraft,
  restoreStep,
  STEP_LABELS,
  type Step,
  stepOf
} from './levelUpSteps'
import { MulticlassPick } from './MulticlassPick'
import { cap, HandCard, Track } from './marks'
import { signed } from './stats'
import { href, updateCharacter } from './store'

export default function LevelUp({ c }: { c: Character }) {
  const draftKey = `duality.levelup.${c.id}.${c.levels.length}`
  const [draft, setDraft] = useState<Draft>(() => restoreDraft(draftKey))
  const [step, setStep] = useState<Step>(() => restoreStep(`${draftKey}.step`))
  const [cardLevel, setCardLevel] = useState<number | null>(null)
  const [undoing, setUndoing] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  /** The step just moved to: once it has drawn, its top is brought into view if above it. */
  const moved = useRef<Step | null>(null)
  useEffect(() => {
    if (moved.current !== step) return
    moved.current = null
    const el = top.current
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' })
  }, [step])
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
  const tier = tierOf(next)
  const now = derive(c)
  const undo =
    level > 1 &&
    (undoing ? (
      <span className="undo-ask">
        Lose level {level} and its cards?
        <Button native size="sm" variant="danger">
          <button
            type="button"
            className="mini danger"
            onClick={() => updateCharacter(c.id, undoLevel)}
          >
            Undo level {level}
          </button>
        </Button>
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => setUndoing(false)}>
            Keep it
          </button>
        </Button>
      </span>
    ) : (
      <Button native variant="quiet">
        <button type="button" className="btn on-plum-ghost" onClick={() => setUndoing(true)}>
          Undo level {level}
        </button>
      </Button>
    ))

  if (level >= MAX_LEVEL)
    return (
      <Frame c={c} now={now} after={now} lines="The highest level" actions={undo}>
        <p className="lvl-done">
          {c.name || 'This character'} is level 10, the highest level.{' '}
          <a href={href.sheet(c.id)}>Back to the sheet</a>
        </p>
      </Frame>
    )

  const { after, hand, over, down } = levelHand(c, draft)
  const problems = levelUpProblems(c, draft)
  const options = advancementOptions(c, draft)
  const pool = cardPool(c, draft)
  const achievement = isAchievementLevel(next)
  const steps: Step[] = [
    ...(achievement ? (['achievement'] as const) : []),
    'advancements',
    'card',
    'review'
  ]
  const shown = steps.includes(step) ? step : (steps[0] as Step)
  const at = steps.indexOf(shown)
  const open = (s: Step) => problems.filter(p => stepOf(p) === s)
  const go = (s: Step) => {
    moved.current = s
    setStep(s)
  }
  // A level can hold two additional cards: one from each of two tier lists.
  const extras = draft.advancements.filter(a => a.kind === 'card')
  const extraCards = extras.map(a => a.card)
  const bothPicked = picksUsed(draft) >= 2
  const levels = [...new Set(pool.map(k => k.level))].sort((a, b) => b - a)
  const shownLevel = cardLevel !== null && levels.includes(cardLevel) ? cardLevel : (levels[0] ?? 1)

  const setAdv = (i: number, patch: Partial<Advancement>) =>
    setDraft(x => ({
      ...x,
      advancements: x.advancements.map((a, j) => (j === i ? { ...a, ...patch } : a))
    }))
  const toggle = <T,>(list: T[] | undefined, item: T): T[] => {
    const has = (list ?? []).includes(item)
    return has ? (list ?? []).filter(x => x !== item) : [...(list ?? []), item].slice(-2)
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

  // Experiences that can be raised: the ones on the sheet, plus this level's new one.
  const expChoices = [
    ...now.experiences,
    ...(achievement && draft.experience?.trim()
      ? [
          {
            index:
              c.experiences.length + c.levels.filter((_, i) => isAchievementLevel(i + 2)).length,
            name: draft.experience.trim(),
            value: 2
          }
        ]
      : [])
  ]

  const rows = changeRows(now, after, { ...draft, ...keptPicks(c, draft) })

  const stepNav = (
    <nav slot="pages" className="sheet-pages lvl-steps" aria-label="Level up steps">
      {steps.map((s, i) => {
        const left = s === 'review' ? problems.length : open(s).length
        const done = s !== 'review' && left === 0
        return (
          <button
            key={s}
            type="button"
            aria-current={shown === s ? 'step' : undefined}
            className={done ? 'done' : undefined}
            onClick={() => go(s)}
          >
            <span className="lvl-step-n" aria-hidden="true">
              {done ? '✓' : i + 1}
            </span>
            <span className="lvl-step-label">{STEP_LABELS[s]}</span>
            {done && <span className="sr-only"> (done)</span>}
          </button>
        )
      })}
    </nav>
  )

  const foot = (
    <div className="lvl-foot">
      {at > 0 ? (
        <Button native>
          <button type="button" className="btn ghost" onClick={() => go(steps[at - 1] as Step)}>
            ‹ {STEP_LABELS[steps[at - 1] as Step]}
          </button>
        </Button>
      ) : (
        <a className="btn ghost" href={href.sheet(c.id)}>
          Cancel
        </a>
      )}
      <span className="lvl-foot-left">
        {problems.length > 0 ? `${problems.length} to do` : `Ready for level ${next}`}
      </span>
      {shown === 'review' ? (
        <Button native>
          <button type="button" className="btn" disabled={problems.length > 0} onClick={confirm}>
            Confirm level {next}
          </button>
        </Button>
      ) : (
        <Button native>
          <button type="button" className="btn" onClick={() => go(steps[at + 1] as Step)}>
            {STEP_LABELS[steps[at + 1] as Step]} ›
          </button>
        </Button>
      )}
    </div>
  )

  return (
    <Frame
      c={c}
      now={now}
      after={after}
      to={next}
      lines={`Level up · ${at + 1} of ${steps.length}: ${STEP_LABELS[shown]}`}
      nav={stepNav}
      actions={undo || null}
    >
      <div className="lvl-step" ref={top}>
        {shown === 'achievement' && (
          <section className="box">
            <div className="box-label">Tier {tier} Achievement</div>
            <div className="lvl-sec">
              <p>
                At level {next} you gain a new Experience at +2 and +1 Proficiency
                {next > 2 ? ', and the marks on your traits clear so they can be raised again' : ''}
                .
              </p>
              <label className="exp-input active">
                <span className="exp-mod">+2</span>
                <input
                  value={draft.experience ?? ''}
                  placeholder="New Experience"
                  aria-label="New Experience"
                  maxLength={60}
                  onChange={e => setDraft(x => ({ ...x, experience: e.target.value }))}
                />
              </label>
            </div>
          </section>
        )}

        {shown === 'advancements' && (
          <section className="box">
            <div className="box-label">
              Advancements
              <span>{Math.min(2, picksUsed(draft))} of 2 chosen</span>
            </div>
            <div className="lvl-sec">
              {draft.advancements.length > 0 && (
                <ul className="picks">
                  {draft.advancements.map((a, i) => (
                    <li key={i}>
                      <div className="pick-head">
                        <b>{ADVANCEMENTS[a.kind].gain}</b>
                        <span className="muted">Tier {a.tier} list</span>
                        <Button native size="sm">
                          <button
                            type="button"
                            className="mini"
                            onClick={() =>
                              setDraft(x => ({
                                ...x,
                                advancements: x.advancements.filter((_, j) => j !== i)
                              }))
                            }
                          >
                            Remove
                          </button>
                        </Button>
                      </div>
                      {a.kind === 'traits' && (
                        <div className="pick-detail">
                          {TRAITS.map(t => {
                            const locked = lockedTraits(c, draft, a).includes(t)
                            return (
                              <Button native key={t}>
                                <button
                                  type="button"
                                  className="facet"
                                  disabled={locked}
                                  title={locked ? 'Already raised in this tier' : undefined}
                                  aria-pressed={!!a.traits?.includes(t)}
                                  onClick={() => setAdv(i, { traits: toggle(a.traits, t) })}
                                >
                                  {cap(t)} {signed(now.traits[t]?.value ?? 0)}
                                </button>
                              </Button>
                            )
                          })}
                        </div>
                      )}
                      {a.kind === 'experiences' && (
                        <div className="pick-detail">
                          {expChoices.map(e => (
                            <Button native key={e.index}>
                              <button
                                type="button"
                                className="facet"
                                aria-pressed={!!a.experiences?.includes(e.index)}
                                onClick={() =>
                                  setAdv(i, { experiences: toggle(a.experiences, e.index) })
                                }
                              >
                                {e.name} {signed(e.value)}
                              </button>
                            </Button>
                          ))}
                        </div>
                      )}
                      {a.kind === 'multiclass' && (
                        <MulticlassPick
                          own={c.class}
                          value={a.multiclass}
                          set={multiclass => setAdv(i, { multiclass })}
                        />
                      )}
                      {a.kind === 'card' && (
                        <p className="pick-detail muted">
                          {a.card
                            ? `Chosen below: ${pool.concat(after.loadout, after.vault).find(k => k.slug === a.card)?.name ?? ''}`
                            : 'Choose it on the Domain card step.'}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {bothPicked && (
                <p className="hint">Both picks are chosen. Remove one to change it.</p>
              )}
              {(bothPicked ? [] : [...new Set(options.map(o => o.tier))]).map(t => (
                <div key={t} className="opt-tier">
                  <h3>
                    Tier {t} options{' '}
                    <small>levels {t === 2 ? '2 to 4' : t === 3 ? '5 to 7' : '8 to 10'}</small>
                  </h3>
                  <ul className="opts">
                    {options
                      .filter(o => o.tier === t)
                      .map(o => (
                        <li key={o.kind} className={o.blocked ? 'blocked' : undefined}>
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              disabled={!!o.blocked}
                              onClick={() =>
                                setDraft(x => ({
                                  ...x,
                                  advancements: [...x.advancements, { kind: o.kind, tier: o.tier }]
                                }))
                              }
                            >
                              Take
                            </button>
                          </Button>
                          <span className="opt-gain">
                            {ADVANCEMENTS[o.kind].gain}
                            {o.cost === 2 && <i> (uses both picks)</i>}
                          </span>
                          <span className="opt-why">{o.blocked}</span>
                          <Track kind="dot" label="Slots used" value={o.used} max={o.slots} />
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {shown === 'advancements' && <LevelGains {...{ c, draft, after, setDraft }} />}

        {shown === 'card' && (
          <section className="box">
            <div className="box-label">
              Domain Card
              <span className="hide-narrow">Level {next} or lower, from your class’s domains</span>
            </div>
            <div className="lvl-sec">
              <div className="toolbar">
                {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in the toolbar */}
                <span className="facets" role="group" aria-label="Card level">
                  {levels.map(l => (
                    <Button native key={l}>
                      <button
                        type="button"
                        className="facet"
                        aria-pressed={shownLevel === l}
                        onClick={() => setCardLevel(l)}
                      >
                        Level {l}
                      </button>
                    </Button>
                  ))}
                </span>
              </div>
              {extras
                .filter(a => !a.card)
                .map(a => (
                  <p key={a.tier} className="hint">
                    Additional card from the Tier {a.tier} list: level{' '}
                    {Math.min(next, a.tier === 2 ? 4 : a.tier === 3 ? 7 : 10)} or lower.
                  </p>
                ))}
              <div className="card-picks masonry">
                {[...after.loadout, ...after.vault]
                  .filter(k => k.slug === draft.card || extraCards.includes(k.slug))
                  .concat(pool.filter(k => k.level === shownLevel))
                  .map(k => {
                    const isLevel = draft.card === k.slug
                    const mine = extras.find(a => a.card === k.slug)
                    const isExtra = !!mine
                    // The first additional-card pick still empty whose tier list reaches this card.
                    const open = extras.find(a => !a.card && cardAllowed(c, draft, k.slug, a.tier))
                    return (
                      <HandCard key={k.slug} card={k} on={isLevel || isExtra}>
                        {!isExtra && (
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              aria-pressed={isLevel}
                              onClick={() =>
                                setDraft(x => ({ ...x, card: isLevel ? null : k.slug }))
                              }
                            >
                              {isLevel ? 'Chosen ✓ level card' : 'Choose as level card'}
                            </button>
                          </Button>
                        )}
                        {!isLevel && (mine || open) && (
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              aria-pressed={isExtra}
                              onClick={() =>
                                setAdv(draft.advancements.indexOf((mine ?? open) as Advancement), {
                                  card: isExtra ? null : k.slug
                                })
                              }
                            >
                              {isExtra ? 'Chosen ✓ additional card' : 'Choose as additional card'}
                            </button>
                          </Button>
                        )}
                      </HandCard>
                    )
                  })}
              </div>
              <div className="exchange">
                <h3>
                  Exchange a card{' '}
                  <small>optional: one you hold for another of its level or lower</small>
                </h3>
                <label>
                  Give up
                  <select
                    value={draft.exchange?.out ?? ''}
                    onChange={e =>
                      setDraft(x => ({
                        ...x,
                        exchange: e.target.value ? { out: e.target.value, in: null } : null
                      }))
                    }
                  >
                    <option value="">No exchange</option>
                    {exchangeable(c).map(k => (
                      <option key={k.slug} value={k.slug}>
                        {k.name} ({cap(k.domain)} {k.level})
                      </option>
                    ))}
                  </select>
                </label>
                {draft.exchange?.out && (
                  <label>
                    Take instead
                    <select
                      value={draft.exchange.in ?? ''}
                      onChange={e =>
                        setDraft(x => ({
                          ...x,
                          exchange: { out: x.exchange?.out ?? null, in: e.target.value || null }
                        }))
                      }
                    >
                      <option value="">Choose a card</option>
                      {exchangePool(c, draft, draft.exchange.out).map(k => (
                        <option key={k.slug} value={k.slug}>
                          {k.name} ({cap(k.domain)} {k.level})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {draft.exchange?.in && (
                  <HandCard
                    card={find.card(draft.exchange.in) as NonNullable<ReturnType<typeof find.card>>}
                    on
                  />
                )}
              </div>
            </div>
          </section>
        )}

        {shown === 'review' && (
          <section className="box">
            <div className="box-label">
              What Changes
              <span>
                Level {level} to {next}
              </span>
            </div>
            <div className="lvl-sec lvl-review">
              <table className="diff">
                <tbody>
                  {rows
                    .filter(([label, a, b]) => a !== b || label === 'Level')
                    .map(([label, a, b]) => (
                      <tr key={label}>
                        <th>{label}</th>
                        <td>{a}</td>
                        <td aria-hidden="true">→</td>
                        <td>
                          <b>{b}</b>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <SetAside
                over={over}
                hand={hand}
                down={down}
                set={aside => setDraft(x => ({ ...x, aside }))}
              />
              <StillToChoose {...{ c, draft, after }} />
              {problems.length > 0 ? (
                <ul className="todo">
                  {problems.map(p => (
                    <li key={p}>
                      <button type="button" className="todo-go" onClick={() => go(stepOf(p))}>
                        {p}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">
                  Everything is chosen. Confirm to add level {next} to the sheet.
                </p>
              )}
            </div>
          </section>
        )}
        {foot}
      </div>
    </Frame>
  )
}
