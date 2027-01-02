/**
 * A campaign's countdowns, a line each: its name, a dot for each step of it, and what is left of it
 * between the presses that take one off and put it back. The name says on hover how that countdown
 * goes down, and holds what a roll takes off it and what is seldom wanted: editing it, back to the
 * start, and taking it away. Players see the same lines with nothing to press.
 */

import { keepPlace, pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useId, useRef, useState } from 'react'
import { Note } from '../builder/Note'
import { useSaid } from '../lib/useSaid'
import { cap } from '../lib/words'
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

/** `takes`: how a roll takes it down, which the GM's own note has as buttons. */
const KINDS: Record<CountdownKind, { name: string; is: string; takes?: string }> = {
  standard: {
    name: 'Standard',
    is: 'Standard countdowns advance every time a player makes an action roll.'
  },
  progress: {
    name: 'Progress',
    is: 'Progress countdowns are dynamic countdowns to positive effects.',
    takes:
      'An action roll takes it down: by 1 on a success with Fear, 2 on a success with Hope, 3 on a critical success.'
  },
  consequence: {
    name: 'Consequence',
    is: 'Consequence countdowns are dynamic countdowns to negative effects.',
    takes:
      'An action roll takes it down: by 1 on a success with Fear, 2 on a failure with Hope, 3 on a failure with Fear.'
  },
  'long-term': {
    name: 'Long-term',
    is: 'Long-term countdowns that advance after rests instead of action rolls.'
  }
}

/** A countdown as the table hears of it: a room of an older make leaves the last two out. */
type Shown = Pick<Countdown, 'id' | 'name' | 'kind' | 'value' | 'start'> &
  Partial<Pick<Countdown, 'loop' | 'triggered'>>

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

function Line({
  c,
  onChange,
  onEdit,
  onRemove
}: {
  c: Shown
  onChange?: (change: (c: Countdown) => Countdown) => void
  onEdit?: () => void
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
  const said = cap(
    [
      c.value === 0 && 'run out',
      c.kind !== 'standard' && kind.name.toLowerCase(),
      c.loop && 'starts again'
    ]
      .filter(Boolean)
      .join(', ')
  )
  const left = c.value === 0 ? 'run out' : `${c.value} left`
  useSaid(`${c.value}/${triggered}`, `${c.name}, ${rang && c.value ? `triggered, ${left}` : left}`)
  const dynamic = c.kind === 'progress' || c.kind === 'consequence' ? c.kind : null
  return (
    <li className={rang ? 'tally rang' : 'tally'} data-cd={c.id}>
      <span className="tally-what">
        <Note
          title={c.name}
          text={
            <>
              <p>
                {kind.is} {!onChange && kind.takes}{' '}
                <a href="/rules/core-gm-mechanics/#countdowns">SRD page 91</a>
              </p>
              {c.loop && (
                <p>
                  Loop countdowns reset to their starting value after their countdown effect is
                  triggered.
                  {triggered > 0 && ` It has run out ${times(triggered)}.`}
                </p>
              )}
            </>
          }
          more={
            onChange &&
            dynamic && (
              <div className="tell-rolls">
                <b>After a roll</b>
                {ROLL_RESULTS.map(r => ({ ...r, n: dynamicTicks(dynamic, r.key) }))
                  .filter(r => r.n > 0)
                  .map(r => (
                    <button
                      key={r.key}
                      type="button"
                      {...pressable(c.value === 0, () => onChange(x => tick(x, r.n)))}
                    >
                      {r.label} <span>−{r.n}</span>
                    </button>
                  ))}
              </div>
            )
          }
          acts={
            onChange && (
              <>
                <button
                  type="button"
                  className="lnk"
                  aria-label={`Edit ${c.name}`}
                  onClick={onEdit}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="lnk"
                  aria-label={`Reset ${c.name} to ${c.start}`}
                  {...pressable(c.value === c.start, () =>
                    onChange(x => ({ ...x, value: x.start }))
                  )}
                >
                  Reset to {c.start}
                </button>
                <button
                  type="button"
                  className="lnk del"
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
        {said && <small>{said}</small>}
        <span className="pips" aria-hidden="true">
          {Array.from({ length: c.start }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: dots alike, in their places
            <i key={i} className={i < c.value ? 'on' : undefined} />
          ))}
        </span>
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

/** How many of them a phone shows until it is asked for all. */
const FEW = 3

/** The rest of a phone's list, once pressed. */
function useFew<T>(list: readonly T[], few: boolean) {
  const [all, setAll] = useState(false)
  const cut = few && !all && list.length > FEW
  return {
    shown: cut ? list.slice(0, FEW) : list,
    showAll: () => setAll(true),
    more: cut && (
      <button type="button" className="lnk" onClick={() => setAll(true)}>
        All {list.length} countdowns
      </button>
    )
  }
}

/** The GM's: each can be ticked, put back, changed and taken away, and new ones begun. */
export function Countdowns({ c, few = false }: { c: Campaign; few?: boolean }) {
  /** What is being written: a new one, or the one with this id. */
  const [form, setForm] = useState<string | null>(null)
  const set = (change: (list: Countdown[]) => Countdown[]) =>
    updateCampaign(c.id, x => ({ ...x, countdowns: change(x.countdowns) }))
  const { shown, showAll, more } = useFew(c.countdowns, few)
  const part = useRef<HTMLElement>(null)
  const was = useRef(form)
  useEffect(() => {
    const closed = was.current
    was.current = form
    // The form is gone with its focus: back to what opened it.
    if (closed && !form)
      part.current
        ?.querySelector<HTMLElement>(
          closed === NEW ? '.part-head .lnk' : `[data-cd="${CSS.escape(closed)}"] .tell`
        )
        ?.focus()
  }, [form])
  return (
    <section className="cds" aria-label="Countdowns" ref={part}>
      <div className="part-head">
        <h2>Countdowns</h2>
        <span className="of">players see these</span>
        {form !== NEW && (
          <button type="button" className="lnk" onClick={() => setForm(NEW)}>
            New<span className="sr-only"> countdown</span>
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <ul>
          {shown.map(cd =>
            form === cd.id ? (
              <li key={cd.id}>
                <CountdownForm
                  was={cd}
                  onSave={next => {
                    // What is left stays, as far as the new size has room for it.
                    set(list =>
                      changed(list, cd.id, x => ({
                        ...x,
                        ...next,
                        value: Math.min(x.value, next.start)
                      }))
                    )
                    setForm(null)
                  }}
                  onClose={() => setForm(null)}
                />
              </li>
            ) : (
              <Line
                key={cd.id}
                c={cd}
                onChange={change => set(list => changed(list, cd.id, change))}
                onEdit={() => setForm(cd.id)}
                onRemove={() =>
                  takeOff(c, 'countdowns', cd.id, `Deleted ${cd.name || 'the countdown'}`)
                }
              />
            )
          )}
        </ul>
      )}
      {more}
      {form === NEW && (
        <CountdownForm
          onSave={({ name, start, kind, loop }) => {
            set(list => [...list, { ...newCountdown(name, start, kind), loop }])
            showAll()
            setForm(null)
          }}
          onClose={() => setForm(null)}
        />
      )}
    </section>
  )
}

const NEW = 'new'

/** A new countdown, or one as it `was`, to change. */
function CountdownForm({
  was,
  onSave,
  onClose
}: {
  was?: Countdown
  onSave: (c: Pick<Countdown, 'name' | 'start' | 'kind' | 'loop'>) => void
  onClose: () => void
}) {
  const [name, setName] = useState(was?.name ?? '')
  const [start, setStart] = useState(was?.start ?? 4)
  const [kind, setKind] = useState<CountdownKind>(was?.kind ?? 'standard')
  const [loop, setLoop] = useState(was?.loop ?? false)
  /** It was to be saved with no name. */
  const [nameless, setNameless] = useState(false)
  const wrong = useId()
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <form
      className="fields cd-new"
      onSubmit={e => {
        e.preventDefault()
        if (name.trim()) onSave({ name: name.trim(), start, kind, loop })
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
          placeholder="Countdown name"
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
      <p className="wide says">
        {KINDS[kind].is} {KINDS[kind].takes}
      </p>
      <label className="wide cd-loop">
        <input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)} />
        Starts again once it runs out
      </label>
      <div className="wide cd-go">
        <Button native>
          <button type="submit" className="go">
            {was ? 'Save' : 'Add'}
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
export function TableCountdowns({ list, few = false }: { list: readonly Shown[]; few?: boolean }) {
  const { shown, more } = useFew(list, few)
  if (!list.length) return null
  return (
    <section className="cds" aria-label="Countdowns">
      <h2>Countdowns</h2>
      <ul>
        {shown.map(cd => (
          <Line key={cd.id} c={cd} />
        ))}
      </ul>
      {more}
    </section>
  )
}
