/** What the sheet's blocks hold: a feature's counter, a card's lasting choices, the answers to its questions. */
import { Button } from 'kithtown/ui/react/button'
import type { Counter } from './abilities'
import { type Character, type Derived, VITALITY, type VitalityGain } from './character'
import { Md, Track } from './marks'
import { Uses } from './Rest'
import { signed } from './stats'
import { updateCharacter } from './store'

export function Features({
  list,
  from,
  uses
}: {
  list: { name: string; text: string }[]
  /** For Mixed Ancestry: which ancestry each feature came from. */
  from?: string[]
  /** On the sheet: each feature's limited uses can be marked spent. */
  uses?: { owner: string; used: string[]; toggle: (key: string) => void }
}) {
  return (
    <div className="ecard-feats">
      {list.map((f, i) =>
        f.name === 'Tip' ? (
          <details key={f.name} className="tip">
            <summary>Tip</summary>
            <Md text={f.text} />
          </details>
        ) : (
          <div key={f.name} className="feat">
            {from?.[i] && <span className="feat-from">{from[i]}</span>}
            <b>{f.name}.</b> <Md text={f.text} />
            {uses && (
              <Uses
                owner={`${uses.owner}:${f.name}`}
                text={f.text}
                used={uses.used}
                toggle={uses.toggle}
              />
            )}
          </div>
        )
      )}
    </div>
  )
}

/** An ability's counter: dots when it holds a few, a number with − and + otherwise. */
export function CounterMarks({
  counter,
  value: stored,
  onChange
}: {
  counter: Counter
  value: number | undefined
  onChange: (n: number) => void
}) {
  const { label, max, min, start } = counter
  const value = Math.max(min, Math.min(max ?? Number.POSITIVE_INFINITY, stored ?? start))
  if (max !== null && min === 0 && max <= 12)
    return (
      <span className="counter">
        <Track kind="dot" label={label} value={value} max={max} onChange={onChange} />
        <span className="counter-label">{label}</span>
      </span>
    )
  return (
    <span className="counter">
      <span className="stepper">
        <Button native>
          <button
            type="button"
            disabled={value <= min}
            aria-label={`${label}: one fewer`}
            onClick={() => onChange(value - 1)}
          >
            −
          </button>
        </Button>
        <span className={min > 0 ? 'stepper-val chosen' : 'stepper-val'}>
          <b>{max === null ? value : `${value}/${max}`}</b>
          {label}
        </span>
        <Button native>
          <button
            type="button"
            disabled={max !== null && value >= max}
            aria-label={`${label}: one more`}
            onClick={() => onChange(value + 1)}
          >
            +
          </button>
        </Button>
      </span>
    </span>
  )
}

export function Answers({
  questions,
  answers,
  all
}: {
  questions: string[] | undefined
  answers: string[]
  /** Show the questions not yet answered too. */
  all?: boolean
}) {
  const rows = (questions ?? [])
    .map((q, i) => [q, (answers[i] ?? '').trim()] as const)
    .filter(([, a]) => all || a)
  return (
    <div className="answers">
      {rows.length ? (
        rows.map(([q, a]) => (
          <p key={q} className={a ? undefined : 'unanswered'}>
            <i>{q}</i> {a}
          </p>
        ))
      ) : (
        <p className="muted">Nothing written yet.</p>
      )}
    </div>
  )
}

/** A card that changed the sheet when taken: its choices, made here, last for good. */
export function ForGood({ c, d, slug }: { c: Character; d: Derived; slug: string }) {
  const choose = (patch: Character['cardChoices']) =>
    updateCharacter(c.id, x => ({ ...x, cardChoices: { ...x.cardChoices, ...patch } }))
  const pick = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter(x => x !== item) : [...list, item].slice(-2)
  if (slug === 'vitality') {
    const mine = c.cardChoices?.vitality ?? []
    return (
      <span className="for-good">
        <span className="hint">
          In your vault for good. {mine.length < 2 ? `Choose ${2 - mine.length} more:` : 'Chosen:'}
        </span>
        {(Object.keys(VITALITY) as VitalityGain[]).map(k => (
          <Button native key={k}>
            <button
              type="button"
              className="facet"
              aria-pressed={mine.includes(k)}
              onClick={() => choose({ vitality: pick(mine, k) })}
            >
              {VITALITY[k]}
            </button>
          </Button>
        ))}
      </span>
    )
  }
  const mine = c.cardChoices?.craft ?? []
  return (
    <span className="for-good">
      <span className="hint">
        In your vault for good.{' '}
        {mine.length === 0
          ? 'Choose two Experiences for +2 each, or one for +3:'
          : mine.length === 1
            ? '+3 to one Experience:'
            : '+2 to two Experiences:'}
      </span>
      {d.experiences.map(e => (
        <Button native key={e.index}>
          <button
            type="button"
            className="facet"
            aria-pressed={mine.includes(e.index)}
            onClick={() => choose({ craft: pick(mine, e.index) })}
          >
            {e.name} {signed(e.value)}
          </button>
        </Button>
      ))}
    </span>
  )
}
