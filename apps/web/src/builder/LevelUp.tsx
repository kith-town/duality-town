/**
 * Levelling up, as its own flow (SRD 2.0 p.53). The page reads top to bottom in
 * the SRD's order: tier achievement, two advancements, the level's domain card.
 * A panel beside it shows every number that changes, and what is still missing
 * before the level can be confirmed. Nothing is saved until then.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import { navigate } from '../lib/router'
import {
  ADVANCEMENTS,
  type Advancement,
  type Character,
  type LevelUp as Draft,
  derive,
  isAchievementLevel,
  levelOf,
  MAX_LEVEL,
  signed,
  TRAITS,
  tierOf,
} from './character'
import { CLASSES, find, SUBCLASSES } from './data'
import {
  advancementOptions,
  applyLevelUp,
  cardAllowed,
  cardPool,
  emptyLevelUp,
  exchangeable,
  exchangePool,
  levelUpProblems,
  lockedTraits,
  picksUsed,
  previewLevelUp,
  undoLevel,
} from './leveling'
import { cap, HandCard, Track } from './marks'
import { href, updateCharacter } from './store'

export default function LevelUp({ c }: { c: Character }) {
  const draftKey = `duality.levelup.${c.id}.${c.levels.length}`
  const [draft, setDraft] = useState<Draft>(() => restore(draftKey))
  const [cardLevel, setCardLevel] = useState<number | null>(null)
  const [undoing, setUndoing] = useState(false)
  const [showDiff, setShowDiff] = useState(false)
  // A reload or a look at the sheet keeps the half-made level; closing the tab drops it.
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(draft))
    } catch {
      // Storage can be full or off; the draft then lives only on this page.
    }
  }, [draftKey, draft])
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
      <Button native size="sm">
        <button type="button" className="mini" onClick={() => setUndoing(true)}>
          Undo level {level}
        </button>
      </Button>
    ))

  if (level >= MAX_LEVEL)
    return (
      <div className="lvl">
        <Head c={c} title="Level 10" />
        <p className="lvl-done">
          {c.name || 'This character'} is level 10, the highest level. {undo}
        </p>
      </div>
    )

  const after = derive(previewLevelUp(c, draft))
  const problems = levelUpProblems(c, draft)
  const options = advancementOptions(c, draft)
  const pool = cardPool(c, draft)
  const achievement = isAchievementLevel(next)
  // A level can hold two additional cards: one from each of two tier lists.
  const extras = draft.advancements.filter((a) => a.kind === 'card')
  const extraCards = extras.map((a) => a.card)
  const bothPicked = picksUsed(draft) >= 2
  const levels = [...new Set(pool.map((k) => k.level))].sort((a, b) => b - a)
  const shownLevel = cardLevel !== null && levels.includes(cardLevel) ? cardLevel : (levels[0] ?? 1)

  const setAdv = (i: number, patch: Partial<Advancement>) =>
    setDraft((x) => ({
      ...x,
      advancements: x.advancements.map((a, j) => (j === i ? { ...a, ...patch } : a)),
    }))
  const toggle = <T,>(list: T[] | undefined, item: T): T[] => {
    const has = (list ?? []).includes(item)
    return has ? (list ?? []).filter((x) => x !== item) : [...(list ?? []), item].slice(-2)
  }
  const confirm = () => {
    updateCharacter(c.id, (x) => applyLevelUp(x, draft))
    try {
      sessionStorage.removeItem(draftKey)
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
            value: 2,
          },
        ]
      : []),
  ]

  const rows: [string, string | number, string | number][] = [
    ['Level', level, next],
    ['Tier', now.tier, tier],
    ['Proficiency', now.proficiency, after.proficiency],
    ['Major threshold', now.major.value, after.major.value],
    ['Severe threshold', now.severe.value, after.severe.value],
    ['Evasion', now.evasion?.value ?? 0, after.evasion?.value ?? 0],
    ['Hit Point slots', now.hp?.value ?? 0, after.hp?.value ?? 0],
    ['Stress slots', now.stress.value, after.stress.value],
    ...TRAITS.map(
      (t) =>
        [cap(t), signed(now.traits[t]?.value ?? 0), signed(after.traits[t]?.value ?? 0)] as [
          string,
          string,
          string,
        ],
    ),
    ...after.experiences.map((e) => {
      const was = now.experiences.find((x) => x.index === e.index)
      return [e.name, was ? signed(was.value) : 'new', signed(e.value)] as [string, string, string]
    }),
    ...after.subclassCards
      .slice(now.subclassCards.length)
      .map((s) => [`${s.stage} card`, 'none', 'gained'] as [string, string, string]),
    ...[...after.loadout, ...after.vault]
      .filter((k) => k.slug === draft.card || extraCards.includes(k.slug))
      .map((k) => [k.name, 'new', `${cap(k.domain)} ${k.level}`] as [string, string, string]),
  ]

  return (
    <div className="lvl">
      <Head c={c} title={`Level ${level} to ${next}`} to={next} />
      <div className="lvl-body">
        <div className="lvl-main">
          {achievement && (
            <section className="box">
              <div className="box-label">1 · Tier {tier} Achievement</div>
              <div className="lvl-sec">
                <p>
                  At level {next} you gain a new Experience at +2 and +1 Proficiency
                  {next > 2
                    ? ', and the marks on your traits clear so they can be raised again'
                    : ''}
                  .
                </p>
                <label className="exp-input active">
                  <span className="exp-mod">+2</span>
                  <input
                    value={draft.experience ?? ''}
                    placeholder="New Experience"
                    aria-label="New Experience"
                    maxLength={60}
                    onChange={(e) => setDraft((x) => ({ ...x, experience: e.target.value }))}
                  />
                </label>
              </div>
            </section>
          )}

          <section className="box">
            <div className="box-label">
              {achievement ? 2 : 1} · Advancements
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
                              setDraft((x) => ({
                                ...x,
                                advancements: x.advancements.filter((_, j) => j !== i),
                              }))
                            }
                          >
                            Remove
                          </button>
                        </Button>
                      </div>
                      {a.kind === 'traits' && (
                        <div className="pick-detail">
                          {TRAITS.map((t) => {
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
                          {expChoices.map((e) => (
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
                          set={(multiclass) => setAdv(i, { multiclass })}
                        />
                      )}
                      {a.kind === 'card' && (
                        <p className="pick-detail muted">
                          {a.card
                            ? `Chosen below: ${pool.concat(after.loadout, after.vault).find((k) => k.slug === a.card)?.name ?? ''}`
                            : 'Choose it in the domain card section below.'}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {bothPicked && (
                <p className="hint">Both picks are chosen. Remove one to change it.</p>
              )}
              {(bothPicked ? [] : [...new Set(options.map((o) => o.tier))]).map((t) => (
                <div key={t} className="opt-tier">
                  <h3>
                    Tier {t} options{' '}
                    <small>levels {t === 2 ? '2 to 4' : t === 3 ? '5 to 7' : '8 to 10'}</small>
                  </h3>
                  <ul className="opts">
                    {options
                      .filter((o) => o.tier === t)
                      .map((o) => (
                        <li key={o.kind} className={o.blocked ? 'blocked' : undefined}>
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              disabled={!!o.blocked}
                              onClick={() =>
                                setDraft((x) => ({
                                  ...x,
                                  advancements: [...x.advancements, { kind: o.kind, tier: o.tier }],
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

          <section className="box">
            <div className="box-label">
              {achievement ? 3 : 2} · Domain Card
              <span className="hide-narrow">Level {next} or lower, from your class’s domains</span>
            </div>
            <div className="lvl-sec">
              <div className="toolbar">
                {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in the toolbar */}
                <span className="facets" role="group" aria-label="Card level">
                  {levels.map((l) => (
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
                .filter((a) => !a.card)
                .map((a) => (
                  <p key={a.tier} className="hint">
                    Additional card from the Tier {a.tier} list: level{' '}
                    {Math.min(next, a.tier === 2 ? 4 : a.tier === 3 ? 7 : 10)} or lower.
                  </p>
                ))}
              <div className="card-picks masonry">
                {[...after.loadout, ...after.vault]
                  .filter((k) => k.slug === draft.card || extraCards.includes(k.slug))
                  .concat(pool.filter((k) => k.level === shownLevel))
                  .map((k) => {
                    const isLevel = draft.card === k.slug
                    const mine = extras.find((a) => a.card === k.slug)
                    const isExtra = !!mine
                    // The first additional-card pick still empty whose tier list reaches this card.
                    const open = extras.find(
                      (a) => !a.card && cardAllowed(c, draft, k.slug, a.tier),
                    )
                    return (
                      <HandCard key={k.slug} card={k} on={isLevel || isExtra}>
                        {!isExtra && (
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              aria-pressed={isLevel}
                              onClick={() =>
                                setDraft((x) => ({ ...x, card: isLevel ? null : k.slug }))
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
                                  card: isExtra ? null : k.slug,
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
                    onChange={(e) =>
                      setDraft((x) => ({
                        ...x,
                        exchange: e.target.value ? { out: e.target.value, in: null } : null,
                      }))
                    }
                  >
                    <option value="">No exchange</option>
                    {exchangeable(c).map((k) => (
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
                      onChange={(e) =>
                        setDraft((x) => ({
                          ...x,
                          exchange: { out: x.exchange?.out ?? null, in: e.target.value || null },
                        }))
                      }
                    >
                      <option value="">Choose a card</option>
                      {exchangePool(c, draft, draft.exchange.out).map((k) => (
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
        </div>

        <aside className={`box lvl-side${showDiff ? ' open' : ''}`}>
          <div className="box-label">
            <span>
              What Changes
              {problems.length > 0 && (
                <span className="todo-count"> · {problems.length} to do</span>
              )}
            </span>
            <Button native>
              <button
                type="button"
                className="strip-btn diff-toggle"
                aria-expanded={showDiff}
                onClick={() => setShowDiff(!showDiff)}
              >
                {showDiff ? 'Hide' : 'Show'}
              </button>
            </Button>
          </div>
          <div className="lvl-sec">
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
            {problems.length > 0 && (
              <ul className="todo">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <Button native>
              <button
                type="button"
                className="btn wide"
                disabled={problems.length > 0}
                onClick={confirm}
              >
                Confirm level {next}
              </button>
            </Button>
            <div className="lvl-side-foot">
              <a className="mini" href={href.sheet(c.id)}>
                Cancel
              </a>
              {undo}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

function restore(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (saved && Array.isArray(saved.advancements))
      return {
        advancements: saved.advancements.filter((a: unknown) => a && typeof a === 'object'),
        card: typeof saved.card === 'string' ? saved.card : null,
        ...(typeof saved.experience === 'string' ? { experience: saved.experience } : {}),
      }
  } catch {
    // A draft that cannot be read is a draft that was never made.
  }
  return emptyLevelUp()
}

function Head({ c, title, to }: { c: Character; title: string; to?: number }) {
  return (
    <header className="sheet-ident">
      <a className="back" href={href.sheet(c.id)} aria-label="Back to the sheet">
        ‹
      </a>
      <div className="sheet-name">
        <h1>Level up</h1>
        <span className="pronouns">{c.name || 'Unnamed'}</span>
      </div>
      <p className="sheet-lines">
        <span>{title}</span>
      </p>
      {to && (
        <span className="sheet-level">
          <b className="was">{to - 1}</b>
          <span aria-hidden="true">›</span>
          <b>{to}</b>
          <span>
            Level
            <br />
            Tier {tierOf(to)}
          </span>
        </span>
      )}
    </header>
  )
}

/** The three choices a multiclass needs: the class, one of its domains, one of its subclasses. */
function MulticlassPick({
  own,
  value,
  set,
}: {
  own: string | null
  value: Advancement['multiclass']
  set: (value: NonNullable<Advancement['multiclass']>) => void
}) {
  const cls = find.class(value?.class ?? null)
  const sub = find.subclass(value?.subclass ?? null)
  return (
    <div className="multi-pick">
      <fieldset className="dice-opts">
        <legend>Class</legend>
        {CLASSES.filter((k) => k.slug !== own).map((k) => (
          <Button native key={k.slug}>
            <button
              type="button"
              className="facet"
              aria-pressed={cls?.slug === k.slug}
              onClick={() => set({ class: k.slug, domain: null, subclass: null })}
            >
              {k.name}
            </button>
          </Button>
        ))}
      </fieldset>
      {cls && (
        <fieldset className="dice-opts">
          <legend>
            Domain <small>cards at or below half your level</small>
          </legend>
          {cls.domains.map((x) => (
            <Button native key={x}>
              <button
                type="button"
                className="facet"
                aria-pressed={value?.domain === x}
                onClick={() =>
                  set({ class: cls.slug, domain: x, subclass: value?.subclass ?? null })
                }
              >
                {cap(x)}
              </button>
            </Button>
          ))}
        </fieldset>
      )}
      {cls && (
        <fieldset className="dice-opts">
          <legend>
            Subclass <small>you take its foundation card</small>
          </legend>
          {SUBCLASSES.filter((x) => x.class === cls.slug).map((x) => (
            <Button native key={x.slug}>
              <button
                type="button"
                className="facet"
                aria-pressed={sub?.slug === x.slug}
                onClick={() =>
                  set({ class: cls.slug, domain: value?.domain ?? null, subclass: x.slug })
                }
              >
                {x.name}
              </button>
            </Button>
          ))}
        </fieldset>
      )}
      {cls && (
        <div className="multi-gain">
          {cls.classFeatures.map((f) => (
            <p key={f.name}>
              <b>{f.name}.</b> {f.text.replace(/\*\*|\*/g, '').split('\n')[0]}
            </p>
          ))}
          {sub?.foundation.map((f) => (
            <p key={f.name}>
              <b>{f.name}</b> <i>({sub.name})</i>
              <b>.</b> {f.text.replace(/\*\*|\*/g, '').split('\n')[0]}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
