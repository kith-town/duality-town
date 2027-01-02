/**
 * Taking a rest, and the limited uses a rest brings back.
 *
 * `RestDialog` is the whole rest in one view: short or long, two downtime
 * moves, then what happened. `Uses` draws a feature's "once per rest" limits as
 * marks to press when the feature is used.
 */

import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { newId } from '../lib/newId'
import type { Character, Derived, Play } from './character'
import { endSession } from './classPools'
import { RestCards } from './DeckMoves'
import { lunarOf, phaseName } from './featurePicks'
import { giftsFrom, heldFeatures, type Party } from './party'
import {
  isDone,
  leftText,
  MAX_PROJECT_NAME,
  MAX_START,
  modeText,
  PROJECT_RESULTS,
  type Project,
  project
} from './projects'
import {
  type Choice,
  consequence,
  MOVES,
  MOVES_PER_REST,
  moveGain,
  moveName,
  movesFor,
  type Rest,
  restSheet,
  SHORT_RESTS_IN_A_ROW,
  takeRest,
  unready,
  useKey,
  usesOf
} from './rests'
import { luckbringers, newSession, OWN_SESSIONS } from './sessions'
import { throwsDice, useRoll } from './useRoll'
import { Window } from './Window'

const UNTIL = { rest: 'your next rest', long: 'your next long rest', session: 'next session' }

/** A feature's limits as marks: pressed means used, until the rest that refreshes it. */
export function Uses({
  owner,
  text,
  used,
  toggle
}: {
  /** What the limit belongs to: "card:book-of-ava", "class:Rally". */
  owner: string
  text: string
  used: string[]
  toggle: (key: string) => void
}) {
  const limits = usesOf(owner, text)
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
            className="tick"
            aria-pressed={on}
            title={
              on
                ? `Used until ${UNTIL[l.kind]}. Press to make it available again`
                : 'Press when you use it'
            }
            onClick={() => toggle(key)}
          >
            {on ? (l.named ? `${l.label}: used` : `Used until ${UNTIL[l.kind]}`) : l.label}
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
  sessions = true
}: {
  c: Character
  d: Derived
  /** Marks the sheet, as one step Undo can take back. */
  mark: (patch: Partial<Play>, say?: string) => void
  close: () => void
  /** The campaign's other characters: their features can add a downtime move or a Hope. */
  party?: Party | null
  /** Whether a new session can be started here: the GM starts the campaign's for everybody. */
  sessions?: boolean
}) {
  const mustBeLong = (c.play.shortRests ?? 0) >= SHORT_RESTS_IN_A_ROW
  const [rest, setRest] = useState<Rest>(mustBeLong ? 'long' : 'short')
  const [choices, setChoices] = useState<Choice[]>([])
  const [done, setDone] = useState<string[] | null>(null)

  const sessionUses = (c.play.used ?? []).filter(k => k.startsWith('session:')).length
  const mine = heldFeatures(d).map(f => f.name)
  const gifts = giftsFrom(party?.allies ?? [])
  const own = {
    martial:
      mine.includes('Martial Preparation') ||
      gifts.some(g => g.rule.name === 'Martial Preparation'),
    tribute: mine.includes('Favor'),
    shape: d.transformation?.slug === 'shapeshifter'
  }
  /** Luckbringer (SRD p.36): a Hope as a session starts, one per Halfling in the party. */
  const luck = luckbringers(c, d, party?.allies ?? [])
  const [started, setStarted] = useState<string | null>(null)
  const beginSession = () => {
    const sessions = c.play.sessions ?? {}
    const patch = {
      ...newSession(c, d, party?.allies ?? []),
      sessions: { ...sessions, [OWN_SESSIONS]: (sessions[OWN_SESSIONS] ?? 0) + 1 }
    }
    mark(patch, 'New session started')
    const moon = lunarOf(patch, mine)
    const gained = (patch.hope ?? c.play.hope) - c.play.hope
    const from = [
      ...(luck.length ? [`${luck.join(' and ')}'s Luckbringer`] : []),
      ...(endSession(c, d).hope ? ['unspent Slayer Dice'] : [])
    ]
    setStarted(
      [
        from.length ? `Gained ${gained} Hope from ${from.join(' and ')}.` : 'New session started.',
        ...(moon ? [`Lunar Phases: ${moon}, ${phaseName(moon)}.`] : []),
        ...(patch.prayer?.length ? [`Prayer Dice: ${patch.prayer.join(', ')}.`] : [])
      ].join(' ')
    )
  }
  const rollSession = useRoll(beginSession)
  const startSession = () =>
    throwsDice(die => newSession(c, d, party?.allies ?? [], die, die))
      ? rollSession()
      : beginSession()

  const pick = (r: Rest) => {
    setRest(r)
    setChoices(choices.filter(x => MOVES[x.move].short || r === 'long'))
  }
  const patchChoice = (i: number, patch: Partial<Choice>) =>
    setChoices(choices.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const projects = c.play.projects ?? []
  const open = projects.filter(p => !isDone(p))
  /** Work on a Project picks the first project still going, or starts a new one. */
  const add = (move: Choice['move']) =>
    setChoices([
      ...choices,
      move !== 'project'
        ? { move }
        : open[0]
          ? { move, project: open[0].id }
          : { move, fresh: project({ id: newId(), name: '' }) }
    ])
  const missing = choices.map(x => unready(x, projects))
  const resting = (die: () => number, asked = rest, moves = choices) =>
    takeRest(
      c.play,
      restSheet(c, d, asked),
      asked,
      moves.map(x => (x.fresh ? { ...x, fresh: project(x.fresh) } : x)),
      die
    )
  /** The rest as it was pressed, whatever is touched while its dice are in the air. */
  const settle = (asked: Rest, moves: Choice[]) => {
    const r = resting(() => roll('1d4').total, asked, moves)
    setRest(asked)
    mark(r.patch, `${asked === 'long' ? 'Long' : 'Short'} rest taken`)
    setDone(r.lines)
  }
  const rollRest = useRoll(settle)
  const take = () => {
    if (missing.some(Boolean)) return
    if (throwsDice(die => resting(die))) rollRest(rest, choices)
    else settle(rest, choices)
  }

  return (
    <Window
      title={done ? `${rest === 'long' ? 'Long' : 'Short'} rest taken` : 'Rest'}
      close={close}
      foot={
        done ? (
          <button type="button" className="btn" onClick={close}>
            Done
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={missing.some(Boolean)}
            title={missing.find(Boolean) ?? undefined}
            onClick={take}
          >
            Take the {rest} rest
          </button>
        )
      }
    >
      {done ? (
        <>
          <ul className="rest-lines">
            {done.map(l => (
              <li key={l}>{l}</li>
            ))}
            {done.length === 0 && <li>No downtime moves taken.</li>}
          </ul>
          <p className="says">
            {consequence(rest)}{' '}
            {rest === 'long'
              ? 'Any features or effects that last until your next rest or until your next long rest expire.'
              : 'Any features or effects that last until your next rest expire.'}
          </p>
        </>
      ) : (
        <>
          <div className="rest-kind">
            {(['short', 'long'] as const).map(r => (
              <Button native key={r}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={rest === r}
                  disabled={r === 'short' && mustBeLong}
                  onClick={() => pick(r)}
                >
                  {r === 'short' ? 'Short rest' : 'Long rest'}
                </button>
              </Button>
            ))}
            <span className="says">
              {mustBeLong
                ? 'Three short rests in a row: this one is a long rest.'
                : `${c.play.shortRests ?? 0} of ${SHORT_RESTS_IN_A_ROW} short rests in a row`}
            </span>
          </div>
          <RestCards c={c} d={d} play={mark} />
          <div className="part-head">
            <h3>Downtime moves</h3>
            <span className="of">
              {choices.length} of {MOVES_PER_REST} chosen
            </span>
          </div>
          <ul className="offers rest-moves">
            {movesFor(rest, own).map(id => (
              <li key={id}>
                <span>
                  <b>{moveName(id, rest)}</b>
                  {choices.some(x => x.move === id) && <span className="of"> Added ✓</span>}
                  <small>{moveGain(id, rest, d.tier)}</small>
                </span>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    disabled={choices.length >= MOVES_PER_REST}
                    aria-label={`Add ${moveName(id, rest)}`}
                    onClick={() => add(id)}
                  >
                    Add
                  </button>
                </Button>
              </li>
            ))}
          </ul>
          {choices.length > 0 && (
            <ol className="offers rest-chosen">
              {choices.map((x, i) => (
                <li key={i} className="on">
                  <b>{moveName(x.move, rest)}</b>
                  {MOVES[x.move].ally && (
                    <Button native>
                      <button
                        type="button"
                        className="facet"
                        aria-pressed={!!x.ally}
                        onClick={() => patchChoice(i, { ally: !x.ally })}
                      >
                        For an ally
                      </button>
                    </Button>
                  )}
                  {x.move === 'prepare' && (
                    <Button native>
                      <button
                        type="button"
                        className="facet"
                        aria-pressed={!!x.together}
                        onClick={() => patchChoice(i, { together: !x.together })}
                      >
                        With the party: 2 Hope
                      </button>
                    </Button>
                  )}
                  {x.move === 'project' && (
                    <ProjectChoice
                      choice={x}
                      open={open}
                      set={patch => patchChoice(i, patch)}
                      missing={missing[i] ?? null}
                    />
                  )}
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini"
                      aria-label={`Remove ${moveName(x.move, rest)}`}
                      onClick={() => setChoices(choices.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </Button>
                </li>
              ))}
            </ol>
          )}
          {started ? (
            <p className="says" role="status">
              {started}
            </p>
          ) : sessions ? (
            <p className="says">
              {sessionUses > 0 &&
                `${sessionUses} once-per-session ${sessionUses === 1 ? 'use is' : 'uses are'} spent. `}
              {luck.length > 0 && `Luckbringer: a Hope as the session starts. `}
              <button type="button" className="lnk" onClick={startSession}>
                Start a new session
              </button>
            </p>
          ) : null}
        </>
      )}
    </Window>
  )
}

const NEW = '+new'

/**
 * Work on a Project, in the rest: which project, or a new one with the
 * countdown the GM gives it, and how the action roll came out when the GM
 * asks for one.
 */
function ProjectChoice({
  choice,
  open,
  set,
  missing
}: {
  choice: Choice
  /** The character's projects still going. */
  open: Project[]
  set: (patch: Partial<Choice>) => void
  missing: string | null
}) {
  const fresh = choice.fresh
  const p = fresh ?? open.find(x => x.id === choice.project)
  const setFresh = (patch: Partial<Project>) => fresh && set({ fresh: { ...fresh, ...patch } })
  return (
    <div className="rest-project">
      <select
        aria-label="Project"
        value={fresh ? NEW : (choice.project ?? '')}
        onChange={e =>
          set(
            e.target.value === NEW
              ? { project: undefined, result: undefined, fresh: project({ id: newId(), name: '' }) }
              : { project: e.target.value, result: undefined, fresh: undefined }
          )
        }
      >
        {open.map(x => (
          <option key={x.id} value={x.id}>
            {x.name} ({leftText(x)})
          </option>
        ))}
        <option value={NEW}>Start a new project…</option>
      </select>
      {fresh && (
        <span className="rest-project-new">
          <input
            value={fresh.name}
            placeholder="What the project is"
            aria-label="New project"
            maxLength={MAX_PROJECT_NAME}
            onChange={e => setFresh({ name: e.target.value })}
          />
          <label className="proj-size">
            Countdown
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_START}
              value={fresh.start}
              onChange={e => {
                const n = Math.min(MAX_START, Math.max(1, Number(e.target.value) || 1))
                setFresh({ start: n, value: n })
              }}
            />
          </label>
          <Button native>
            <button
              type="button"
              className="facet"
              aria-pressed={fresh.roll}
              title="Each time a PC makes the Work on a Project move, they either advance their project’s countdown automatically or make an action roll to advance it (GM’s choice)."
              onClick={() => set({ fresh: { ...fresh, roll: !fresh.roll }, result: undefined })}
            >
              Action roll to advance
            </button>
          </Button>
        </span>
      )}
      {p && !fresh && <small>{modeText(p)}</small>}
      {p?.roll && (
        // biome-ignore lint/a11y/useSemanticElements: a row of toggles inside a list item
        <span className="rest-results" role="group" aria-label="How the action roll came out">
          {PROJECT_RESULTS.map(r => (
            <Button native key={r.key}>
              <button
                type="button"
                className="facet"
                aria-pressed={choice.result === r.key}
                onClick={() => set({ result: r.key })}
              >
                {r.label}
              </button>
            </Button>
          ))}
        </span>
      )}
      {missing && <small className="rest-missing">{missing}</small>}
    </div>
  )
}
