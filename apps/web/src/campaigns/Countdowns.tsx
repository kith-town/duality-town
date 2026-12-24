/**
 * A campaign's countdowns, a line each: its name, and what is left of it between the presses that take
 * one off and put it back. The name says on hover how that countdown goes down, and holds what is
 * seldom wanted: a roll's ticks, back to the start, and taking it away. Players see the same lines
 * with nothing to press.
 */

import { keepPlace, pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useId, useRef, useState } from 'react'
import { Note } from '../builder/Note'
import { useSaid } from '../lib/useSaid'
import { MAX_NAME } from '../table/protocol'
import { takeOff } from './CampaignNotes'
import { type Campaign, newCountdown } from './campaign'
import {
  type Countdown,
  type CountdownKind,
  canUntick,
  dynamicTicks,
  ROLL_RESULTS,
  tick,
  untick
} from './encounter'
import { updateCampaign } from './store'

const KINDS: Record<CountdownKind, { name: string; ticks: string }> = {
  standard: { name: 'Standard', ticks: 'Goes down by 1 whenever a player makes an action roll.' },
  progress: {
    name: 'Progress',
    ticks:
      'Counts toward something good. An action roll takes it down: by 1 on a success with Fear, 2 on a success with Hope, 3 on a critical success.'
  },
  consequence: {
    name: 'Consequence',
    ticks:
      'Counts toward something bad. An action roll takes it down: by 1 on a success with Fear, 2 on a failure with Hope, 3 on a failure with Fear.'
  },
  'long-term': { name: 'Long-term', ticks: 'Goes down after a rest, not after an action roll.' }
}
const RULES = { page: 91, href: '/rules/core-gm-mechanics/#countdowns' }

/** A countdown as the table hears of it: a room of an older make leaves the last two out. */
type Shown = Pick<Countdown, 'id' | 'name' | 'kind' | 'value' | 'start'> &
  Partial<Pick<Countdown, 'loop' | 'triggered'>>

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

function Line({
  c,
  onChange,
  onRemove
}: {
  c: Shown
  onChange?: (change: (c: Countdown) => Countdown) => void
  onRemove?: () => void
}) {
  const kind = KINDS[c.kind]
  const triggered = c.triggered ?? 0
  // A loop goes from 1 back to its start, so the number alone would hide that it came round: it is
  // marked there, until it moves on.
  const before = useRef(triggered)
  const rang = c.value === 0 || (c.value === c.start && triggered > before.current)
  useEffect(() => {
    if (c.value !== c.start) before.current = triggered
  }, [c.value, c.start, triggered])
  const said = [
    c.value === 0 ? 'Run out' : `of ${c.start}`,
    c.kind !== 'standard' && kind.name.toLowerCase(),
    c.loop && 'loops'
  ]
    .filter(Boolean)
    .join(', ')
  const left = c.value === 0 ? 'run out' : `${c.value} left`
  useSaid(`${c.value}/${triggered}`, `${c.name}, ${rang && c.value ? `triggered, ${left}` : left}`)
  const dynamic = c.kind === 'progress' || c.kind === 'consequence' ? c.kind : null
  return (
    <li className={rang ? 'tally rang' : 'tally'}>
      <span className="tally-what">
        <Note
          title={c.name}
          text={
            <>
              <p>{kind.ticks}</p>
              {c.loop && <p>Once it runs out it starts again.</p>}
            </>
          }
          {...RULES}
          acts={
            onChange && (
              <>
                {dynamic &&
                  ROLL_RESULTS.map(r => ({ ...r, n: dynamicTicks(dynamic, r.key) }))
                    .filter(r => r.n > 0)
                    .map(r => (
                      <button
                        key={r.key}
                        type="button"
                        className="lnk"
                        {...pressable(c.value === 0, () => onChange(x => tick(x, r.n)))}
                      >
                        {r.label} −{r.n}
                      </button>
                    ))}
                <button
                  type="button"
                  className="lnk"
                  aria-label={`Reset ${c.name}`}
                  {...pressable(c.value === c.start, () =>
                    onChange(x => ({ ...x, value: x.start }))
                  )}
                >
                  Back to {c.start}
                </button>
                <button
                  type="button"
                  className="lnk"
                  aria-label={`Delete ${c.name}`}
                  onClick={e => {
                    keepPlace(e.currentTarget, '.tell')
                    onRemove?.()
                  }}
                >
                  Delete
                </button>
              </>
            )
          }
        >
          {c.name}
        </Note>
        <small>
          {said}
          {c.loop && triggered > 0 && `, triggered ${times(triggered)}`}
        </small>
      </span>
      <span className="stepper">
        {onChange && (
          <button
            type="button"
            aria-label={`Take one off ${c.name}`}
            {...pressable(c.value === 0, () => onChange(tick))}
          >
            −
          </button>
        )}
        <b className="num" title={`${c.value} left of ${c.start}`}>
          {c.value}
        </b>
        {onChange && (
          <button
            type="button"
            aria-label={`Put one back on ${c.name}`}
            {...pressable(!canUntick(c), () => onChange(untick))}
          >
            +
          </button>
        )}
      </span>
    </li>
  )
}

/** The campaign's countdowns with one changed. */
export const changed = (
  list: Countdown[],
  id: string,
  change: (c: Countdown) => Countdown
): Countdown[] => list.map(c => (c.id === id ? change(c) : c))

/** The GM's: each can be ticked, put back and taken away, and new ones begun. */
export function Countdowns({ c }: { c: Campaign }) {
  const [adding, setAdding] = useState(false)
  const set = (change: (list: Countdown[]) => Countdown[]) =>
    updateCampaign(c.id, x => ({ ...x, countdowns: change(x.countdowns) }))
  const opener = useRef<HTMLButtonElement>(null)
  const was = useRef(false)
  useEffect(() => {
    // The form is gone with its focus: back to what opened it.
    if (was.current && !adding) opener.current?.focus()
    was.current = adding
  }, [adding])
  return (
    <section className="cds" aria-label="Countdowns">
      <div className="part-head">
        <h2>Countdowns</h2>
        <span className="of">players see these</span>
        {!adding && (
          <button ref={opener} type="button" className="lnk" onClick={() => setAdding(true)}>
            New<span className="sr-only"> countdown</span>
          </button>
        )}
      </div>
      {c.countdowns.length > 0 && (
        <ul>
          {c.countdowns.map(cd => (
            <Line
              key={cd.id}
              c={cd}
              onChange={change => set(list => changed(list, cd.id, change))}
              onRemove={() =>
                takeOff(c, 'countdowns', cd.id, `Deleted ${cd.name || 'the countdown'}`)
              }
            />
          ))}
        </ul>
      )}
      {adding && (
        <NewCountdown
          onAdd={cd => {
            set(list => [...list, cd])
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  )
}

function NewCountdown({ onAdd, onClose }: { onAdd: (c: Countdown) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [start, setStart] = useState(4)
  const [kind, setKind] = useState<CountdownKind>('standard')
  const [loop, setLoop] = useState(false)
  /** Add was pressed with no name. */
  const [nameless, setNameless] = useState(false)
  const wrong = useId()
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <form
      className="fields cd-new"
      onSubmit={e => {
        e.preventDefault()
        if (name.trim()) onAdd({ ...newCountdown(name.trim(), start, kind), loop })
        else {
          setNameless(true)
          first.current?.focus()
        }
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onClose()
      }}
    >
      <label className="wide">
        Countdown name
        <input
          ref={first}
          value={name}
          maxLength={MAX_NAME}
          placeholder="The bridge burns"
          aria-invalid={nameless || undefined}
          aria-describedby={nameless ? wrong : undefined}
          onChange={e => {
            setName(e.target.value)
            setNameless(false)
          }}
        />
      </label>
      {nameless && (
        <p id={wrong} className="wide wrong" role="alert">
          Give the countdown a name.
        </p>
      )}
      <label>
        Starts at
        <input
          type="number"
          min={1}
          max={12}
          value={start}
          onChange={e => setStart(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
        />
      </label>
      <label>
        Kind
        <select value={kind} onChange={e => setKind(e.target.value as CountdownKind)}>
          {(Object.keys(KINDS) as CountdownKind[]).map(k => (
            <option key={k} value={k}>
              {KINDS[k].name}
            </option>
          ))}
        </select>
      </label>
      <p className="wide says">{KINDS[kind].ticks}</p>
      <label className="wide cd-loop">
        <input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)} />
        Starts again once it runs out
      </label>
      <div className="wide cd-go">
        <Button native>
          <button type="submit" className="go">
            Add
          </button>
        </Button>
        <button type="button" className="lnk" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** The players': the same countdowns, to read. */
export function TableCountdowns({ list }: { list: readonly Shown[] }) {
  if (!list.length) return null
  return (
    <section className="cds" aria-label="Countdowns">
      <h2>Countdowns</h2>
      <ul>
        {list.map(cd => (
          <Line key={cd.id} c={cd} />
        ))}
      </ul>
    </section>
  )
}
