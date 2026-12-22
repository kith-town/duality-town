/** The cards the sheet deals: a section's box, a class's or ancestry's abilities, and the counters on them. */
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { abilities, addsOnly, type Counter, type CounterContext, counterFor } from './abilities'
import { type Character, type Derived, VITALITY, type VitalityGain } from './character'
import { FoldButton } from './Fold'
import { Md, PlayCard, Track } from './marks'
import { Uses } from './Rest'
import { usesOf } from './rests'
import { signed } from './stats'
import { updateCharacter } from './store'

/**
 * An entity card: the reference pages' box, with the kind of thing in the strip
 * and its SRD page at the right. With a key it folds down to its feature names.
 */
export function ECard({
  kind,
  domains,
  type,
  page,
  k,
  folded,
  fold,
  names,
  children
}: {
  /** What sort of thing the card is: it colours the strip. */
  kind?: 'class' | 'heritage' | 'gear' | 'plain'
  domains?: string[]
  type: string
  page?: number
  k?: string
  folded?: (key: string) => boolean
  fold?: (key: string) => void
  names?: { name: string }[]
  children: ReactNode
}) {
  const shut = !!k && !!folded?.(k)
  return (
    <article
      className={`box ecard${shut ? ' shut' : ''}`}
      data-kind={kind ?? 'plain'}
      style={
        domains?.length
          ? ({
              '--d1': `var(--domain-${domains[0]})`,
              '--d2': `var(--domain-${domains[1] ?? domains[0]})`
            } as React.CSSProperties)
          : undefined
      }
    >
      <div className="box-label">
        {k && fold ? (
          <FoldButton className="strip-fold" shut={shut} onClick={() => fold(k)}>
            <span className="caret" aria-hidden="true">
              {shut ? '▸' : '▾'}
            </span>
            {type}
          </FoldButton>
        ) : (
          <span>{type}</span>
        )}
        {page && <span className="strip-src">SRD p.{page}</span>}
      </div>
      <div className="ecard-body">
        {children}
        {shut && names && <p className="ecard-names">{names.map(f => f.name).join(' · ')}</p>}
      </div>
    </article>
  )
}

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

type CardLook = Pick<
  React.ComponentProps<typeof PlayCard>,
  | 'color'
  | 'color2'
  | 'icons'
  | 'glyph'
  | 'banner'
  | 'type'
  | 'href'
  | 'page'
  | 'badge'
  | 'badgeTitle'
>

/**
 * A card with several features, dealt as one card per ability. Each card holds
 * what its ability tracks: limited uses, and a counter for tokens, Favor, a die.
 * Tips and Notes fold into the ability they follow.
 */
export function Abilities({
  list,
  owner,
  look,
  extra,
  x,
  counters,
  setCounter,
  uses,
  folded,
  fold,
  short,
  open,
  counted
}: {
  list: { name: string; text: string }[]
  /** Who the abilities belong to, as uses are keyed: "class", "subclass:Foundation". */
  owner: string
  look: (a: { name: string }, index: number) => CardLook
  /** Anything else an ability tracks that is kept elsewhere (Vampire's Feed). */
  extra?: (a: { name: string }) => ReactNode
  x: CounterContext
  counters: Record<string, number>
  setCounter: (key: string, n: number) => void
  uses: { used: string[]; toggle: (key: string) => void }
  folded: (key: string) => boolean
  fold: (key: string) => void
  /** An ability that is only a number the sheet has counted already starts short. */
  short: (key: string) => boolean
  open: (key: string) => void
  counted: Map<string, string>
}) {
  return (
    <>
      {abilities(list).map((a, i) => {
        const key = `${owner}:${a.name}`
        const counter = counterFor(a, x)
        const more = extra?.(a)
        const tracks = !!counter || usesOf(key, a.text).length > 0 || !!more
        const where = tracks || !addsOnly(a.text) ? undefined : counted.get(a.name)
        const face = look(a, i)
        const shut = where ? short(`ab:${key}`) : folded(`ab:${key}`)
        return (
          <PlayCard
            key={key}
            className="ability"
            {...face}
            type={where && shut ? `Counted in ${where}` : face.type}
            name={a.name}
            shut={shut}
            fold={() => (where ? open : fold)(`ab:${key}`)}
            foot={
              tracks ? (
                <>
                  {counter && (
                    <CounterMarks
                      counter={counter}
                      value={counters[key]}
                      onChange={n => setCounter(key, n)}
                    />
                  )}
                  {more}
                  <Uses owner={key} text={a.text} {...uses} />
                </>
              ) : undefined
            }
          >
            <Md text={a.text} />
            {a.asides.map(t => (
              <details key={t.name} className="tip">
                <summary>{t.name}</summary>
                <Md text={t.text} />
              </details>
            ))}
          </PlayCard>
        )
      })}
    </>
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
        <span className="counter-label">
          {label}{' '}
          <b>
            {value}/{max}
          </b>
        </span>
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
