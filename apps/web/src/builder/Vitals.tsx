/** The sheet's fight controls: the compact bar's steppers and the damage threshold rail. */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { has } from '../campaigns/rulesets'
import type { Character, Derived } from './character'
import {
  blockedBy,
  type HitOption,
  notesFor,
  optionsFor,
  sayHit,
  settleHit,
  slotKind
} from './hits'
import { Calc, working } from './marks'
import type { PlayFn } from './Sheet'
import { Facet, Opts } from './trayParts'

const SEVERITY = [
  { name: 'Minor', hp: 1 },
  { name: 'Major', hp: 2 },
  { name: 'Severe', hp: 3 }
] as const

/** HP, Stress, Armor or Hope as a number with − and +, for the compact bar. */
export function Stepper({
  label,
  value,
  max,
  onChange,
  hope
}: {
  label: string
  value: number
  max: number
  onChange: (n: number) => void
  hope?: boolean
}) {
  return (
    <span className={`stepper${hope ? ' is-hope' : ''}`}>
      <Button native>
        <button
          type="button"
          disabled={value <= 0}
          aria-label={`${label}: one fewer`}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
      </Button>
      <span className="stepper-val">
        <b>
          {value}/{max}
        </b>
        {label}
      </span>
      <Button native>
        <button
          type="button"
          disabled={value >= max}
          aria-label={`${label}: one more`}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </Button>
    </span>
  )
}

/** The bands a hit can land in: Massive damage (SRD p.50, optional) is twice Severe, for 4 HP. */
const bandsOf = (c: Character) =>
  has(c.campaign?.rules, 'core.massive') ? [...SEVERITY, { name: 'Massive', hp: 4 }] : SEVERITY

/** The threshold rail. Pick the damage you took: `DamageAsk` then says what it marks. */
export function DamageRail({
  c,
  d,
  taken,
  take
}: {
  c: Character
  d: Derived
  /** The band picked, by its place on the rail. */
  taken: number | null
  take: (band: number | null) => void
}) {
  return (
    <div className="damage">
      <div className="thresholds">
        {bandsOf(c).map((s, i) => (
          <span key={s.name} className="th-part">
            {(i === 1 || i === 2) && (
              <Calc
                className="th-num"
                lines={working(i === 1 ? d.major : d.severe)}
                total={(i === 1 ? d.major : d.severe).value}
              >
                {(i === 1 ? d.major : d.severe).value}
              </Calc>
            )}
            {i === 3 && (
              <Calc
                className="th-num"
                lines={[`${d.severe.value} Severe × 2`]}
                total={d.severe.value * 2}
              >
                {d.severe.value * 2}
              </Calc>
            )}
            <Button native>
              <button
                type="button"
                className="th-band"
                disabled={!d.hp?.value}
                aria-pressed={taken === i}
                onClick={() => take(taken === i ? null : i)}
                // The question takes the focus a frame after it opens: Escape works here too.
                onKeyDown={e => e.key === 'Escape' && taken === i && take(null)}
              >
                <b>{s.name}</b>
                <span>
                  <i>mark </i>
                  {s.hp} HP
                </span>
              </button>
            </Button>
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * The question a hit asks, under the marks it is about to change: mark the Hit Points, or an
 * Armor Slot first. Under the two answers, what this character's armor, class, ancestry and
 * cards can do about it; one picked changes what the answers say and mark (`hits.ts`).
 */
export function DamageAsk({
  c,
  d,
  band,
  play,
  close
}: {
  c: Character
  d: Derived
  band: number
  play: PlayFn
  close: () => void
}) {
  const [picked, setPicked] = useState<string[]>([])
  const ask = useRef<HTMLDivElement>(null)
  // It floats, so nothing below it moves. Focus goes to its first answer (a frame on, for the
  // kit's buttons to settle), and a phone scrolls to it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a hit in another band is a new question
  useEffect(() => {
    setPicked([])
    const frame = requestAnimationFrame(() => {
      ask.current?.querySelector('button')?.focus({ preventScroll: true })
      ask.current?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [band])
  const hit = bandsOf(c)[band]
  if (!hit) return null
  const options = optionsFor(c, d, hit.hp)
  const on = options.filter(o => picked.includes(o.key))
  const bare = settleHit(c, d, hit.hp, false, on)
  const armored = settleHit(c, d, hit.hp, true, on)
  // An Armor Slot is offered while one is left and it would do something.
  const answers = [false, ...(armored.armor > bare.armor ? [true] : [])]
  const only = slotKind(d)
  const notes = notesFor(c, d)
  const also = [...notes.before, ...notes.after]
  const commit = (slot: boolean) => {
    const done = settleHit(c, d, hit.hp, slot, on, () => roll('1d6').total)
    play(done.patch, done.lines.join(' · ') || undefined)
    close()
  }
  const pick = (o: HitOption) =>
    setPicked(
      picked.includes(o.key)
        ? picked.filter(k => k !== o.key)
        : [
            ...picked.filter(k => !o.oneOf || options.find(x => x.key === k)?.oneOf !== o.oneOf),
            o.key
          ]
    )
  const chips = (legend: string, list: HitOption[]) =>
    list.length > 0 && (
      <Opts legend={legend}>
        {list.map(o => {
          const why = picked.includes(o.key) ? null : blockedBy(c, d, o, on)
          return (
            <Facet
              key={o.key}
              on={picked.includes(o.key)}
              disabled={!!why}
              {...(why ? { title: why } : {})}
              onClick={() => pick(o)}
            >
              {o.name}{' '}
              <small>
                {o.gives}
                {o.when ? `, ${o.when}` : ''}
              </small>
            </Facet>
          )
        })}
      </Opts>
    )
  return (
    <div className="ask-well">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the prompt from any button in it */}
      <div className="damage-ask" ref={ask} onKeyDown={e => e.key === 'Escape' && close()}>
        <b>{hit.name} damage.</b>
        {answers.map(slot => (
          <Button native key={String(slot)} {...(slot ? { variant: 'quiet' as const } : {})}>
            <button
              type="button"
              className={slot ? 'btn ghost' : 'btn'}
              onClick={() => commit(slot)}
            >
              {sayHit(slot ? armored : bare)}
              {slot && only ? ` (${only} damage only)` : ''}
            </button>
          </Button>
        ))}
        <Button native size="sm">
          <button type="button" className="mini" onClick={close}>
            Cancel
          </button>
        </Button>
        {chips(
          'Yours to use',
          options.filter(o => !o.kind)
        )}
        {chips(
          'If it’s physical',
          options.filter(o => o.kind === 'physical')
        )}
        {also.length > 0 && (
          <details className="ask-also">
            <summary>Also: {also.map(n => n.name).join(', ')}</summary>
            <ul>
              {notes.before.map(n => (
                <li key={n.name}>
                  Before you compare, <b>{n.name}</b>: {n.text}
                </li>
              ))}
              {notes.after.map(n => (
                <li key={n.name}>
                  After, <b>{n.name}</b>: {n.text}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}
