/**
 * Taking a rest, and the limited uses a rest brings back.
 *
 * `RestDialog` is the whole rest in one view: short or long, two downtime
 * moves, then what happened. `Uses` draws a feature's "once per rest" limits as
 * marks to press when the feature is used.
 */
import { roll } from '@randsum/roller'
import { useEffect, useRef, useState } from 'react'
import type { Character, Derived, Play } from './character'
import { giftsFrom, heldFeatures, type Party } from './party'
import {
  type Choice,
  consequence,
  limitsIn,
  MOVES,
  MOVES_PER_REST,
  moveGain,
  moveName,
  movesFor,
  type Rest,
  refreshed,
  SHORT_RESTS_IN_A_ROW,
  takeRest,
  useKey,
} from './rests'

const UNTIL = { rest: 'your next rest', long: 'your next long rest', session: 'next session' }

/** A feature's limits as marks: pressed means used, until the rest that refreshes it. */
export function Uses({
  owner,
  text,
  used,
  toggle,
}: {
  /** What the limit belongs to: "card:book-of-ava", "class:Rally". */
  owner: string
  text: string
  used: string[]
  toggle: (key: string) => void
}) {
  const limits = limitsIn(text)
  if (!limits.length) return null
  return (
    <span className="uses">
      {limits.map((l, i) => {
        const key = useKey(l.kind, owner, i)
        const on = used.includes(key)
        return (
          <button
            key={i}
            type="button"
            className="facet use"
            aria-pressed={on}
            title={on ? 'Press to make it available again' : 'Press when you use it'}
            onClick={() => toggle(key)}
          >
            {on ? `Used until ${UNTIL[l.kind]}` : l.label}
          </button>
        )
      })}
    </span>
  )
}

export function RestDialog({
  c,
  d,
  mark,
  close,
  party,
}: {
  c: Character
  d: Derived
  /** Marks the sheet, as one step Undo can take back. */
  mark: (patch: Partial<Play>) => void
  close: () => void
  /** The campaign's other characters: their features can add a downtime move or a Hope. */
  party?: Party | null
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const mustBeLong = (c.play.shortRests ?? 0) >= SHORT_RESTS_IN_A_ROW
  const [rest, setRest] = useState<Rest>(mustBeLong ? 'long' : 'short')
  const [choices, setChoices] = useState<Choice[]>([])
  const [done, setDone] = useState<string[] | null>(null)
  useEffect(() => dialog.current?.showModal(), [])

  const sessionUses = (c.play.used ?? []).filter((k) => k.startsWith('session:')).length
  const mine = heldFeatures(d).map((f) => f.name)
  const gifts = giftsFrom(party?.allies ?? [])
  const martial =
    mine.includes('Martial Preparation') || gifts.some((g) => g.rule.name === 'Martial Preparation')
  /** Luckbringer (SRD p.36): everyone in the party gains a Hope as a session starts, one per Halfling. */
  const luck = [
    ...(mine.includes('Luckbringer') ? [c.name || 'You'] : []),
    ...gifts
      .filter((g) => g.rule.name === 'Luckbringer')
      .map((g) => g.ally.c.name || g.ally.player),
  ]
  const [started, setStarted] = useState<string | null>(null)
  const startSession = () => {
    const hope = Math.min(d.hopeMax, c.play.hope + luck.length)
    mark({ used: refreshed(c.play.used ?? [], 'session'), hope })
    setStarted(
      luck.length
        ? `Gained ${hope - c.play.hope} Hope from ${luck.join(' and ')}'s Luckbringer.`
        : 'New session started.',
    )
  }

  const pick = (r: Rest) => {
    setRest(r)
    setChoices(choices.filter((x) => MOVES[x.move].short || r === 'long'))
  }
  const patchChoice = (i: number, patch: Partial<Choice>) =>
    setChoices(choices.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const take = () => {
    const r = takeRest(
      c.play,
      { tier: d.tier, hopeMax: d.hopeMax, companionSlots: d.companion?.stressSlots ?? 0 },
      rest,
      choices,
      () => roll('1d4').total,
    )
    mark(r.patch)
    setDone(r.lines)
  }

  return (
    <dialog className="rest" ref={dialog} onClose={close} aria-labelledby="rest-title">
      <header className="rest-head">
        <h2 id="rest-title">
          {done ? `${rest === 'long' ? 'Long' : 'Short'} rest taken` : 'Rest'}
        </h2>
        <button type="button" className="dice-close" aria-label="Close" onClick={close}>
          ×
        </button>
      </header>
      {done ? (
        <div className="rest-body">
          <ul className="rest-lines">
            {done.map((l) => (
              <li key={l}>{l}</li>
            ))}
            {done.length === 0 && <li>No downtime moves taken.</li>}
          </ul>
          <p className="hint">
            {consequence(rest)} Effects that last until your next rest
            {rest === 'long' ? ' or long rest' : ''} end. You can move cards between your loadout
            and vault for free.
          </p>
          <div className="dice-actions">
            <button type="button" className="btn" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="rest-body">
          <div className="rest-kind">
            {(['short', 'long'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className="facet"
                aria-pressed={rest === r}
                disabled={r === 'short' && mustBeLong}
                onClick={() => pick(r)}
              >
                {r === 'short' ? 'Short rest' : 'Long rest'}
              </button>
            ))}
            <span className="hint">
              {mustBeLong
                ? 'Three short rests in a row: this one is a long rest.'
                : `${c.play.shortRests ?? 0} of ${SHORT_RESTS_IN_A_ROW} short rests in a row`}
            </span>
          </div>
          <h3 className="rest-sub">
            Downtime moves{' '}
            <small>
              {choices.length} of {MOVES_PER_REST} chosen
            </small>
          </h3>
          <ul className="rest-moves">
            {movesFor(rest, martial).map((id) => (
              <li key={id}>
                <span>
                  <b>{moveName(id, rest)}</b>
                  <small>{moveGain(id, rest, d.tier)}</small>
                </span>
                <button
                  type="button"
                  className="mini"
                  disabled={choices.length >= MOVES_PER_REST}
                  aria-label={`Add ${moveName(id, rest)}`}
                  onClick={() => setChoices([...choices, { move: id }])}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
          {choices.length > 0 && (
            <ol className="rest-chosen">
              {choices.map((x, i) => (
                <li key={i}>
                  <b>{moveName(x.move, rest)}</b>
                  {MOVES[x.move].ally && (
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={!!x.ally}
                      onClick={() => patchChoice(i, { ally: !x.ally })}
                    >
                      For an ally
                    </button>
                  )}
                  {x.move === 'prepare' && (
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={!!x.together}
                      onClick={() => patchChoice(i, { together: !x.together })}
                    >
                      With the party: 2 Hope
                    </button>
                  )}
                  <button
                    type="button"
                    className="mini"
                    aria-label={`Remove ${moveName(x.move, rest)}`}
                    onClick={() => setChoices(choices.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="dice-actions">
            <button type="button" className="btn" onClick={take}>
              Take the {rest} rest
            </button>
          </div>
          {started ? (
            <p className="hint" role="status">
              {started}
            </p>
          ) : (
            (sessionUses > 0 || luck.length > 0) && (
              <p className="hint">
                {sessionUses > 0 &&
                  `${sessionUses} once-per-session ${sessionUses === 1 ? 'use is' : 'uses are'} spent. `}
                {luck.length > 0 && `Luckbringer: a Hope as the session starts. `}
                <button type="button" className="mini" onClick={startSession}>
                  Start a new session
                </button>
              </p>
            )
          )}
        </div>
      )}
    </dialog>
  )
}
