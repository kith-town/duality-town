/** The sheet's fight controls: the phone row's steppers and the damage threshold rail. */
import { roll } from '@randsum/roller'
import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { has } from '../campaigns/rulesets'
import { cap } from '../lib/words'
import type { Character, Derived } from './character'
import {
  blockedBy,
  type HitOption,
  hitFacts,
  notesFor,
  optionsFor,
  sayHit,
  settleHit,
  slotKind,
  stressFact
} from './hits'
import { working } from './marks'
import { Note } from './Note'
import type { PlayFn } from './Sheet'
import type { Stat } from './stats'
import { Opts } from './trayParts'
import { throwsDice, useRoll } from './useRoll'

const SEVERITY = [
  { name: 'Minor', hp: 1 },
  { name: 'Major', hp: 2 },
  { name: 'Severe', hp: 3 }
] as const

/** HP, Stress, Armor or Hope as a number with − and +, for a phone's row. */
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
          aria-label={`${label}: one fewer`}
          {...pressable(value <= 0, () => onChange(value - 1))}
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
          aria-label={`${label}: one more`}
          {...pressable(value >= max, () => onChange(value + 1))}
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

/** What a threshold adds up from, saying which parts are the Proficiency (`threshold` in character.ts). */
const thresholdSum = (s: Stat): string[] =>
  working(s).map(line => line.replace(/^(\+\d+ (?:Shell|Rise Up))$/, '$1 (Proficiency)'))

/**
 * The threshold rail. Pick the damage you took: `DamageAsk` then says what it marks. Without `take`
 * it is only to be read, and `unset` has no numbers yet.
 */
export function DamageRail({
  c,
  d,
  taken = null,
  take,
  unset = false
}: {
  c: Character
  d: Derived
  /** The band picked, by its place on the rail. */
  taken?: number | null
  take?: (band: number | null) => void
  unset?: boolean
}) {
  /** The damage a band starts at. */
  const from = (band: number) =>
    band === 1 ? d.major.value : d.severe.value * (band === 3 ? 2 : 1)
  const words = (s: { name: string; hp: number }) => (
    <>
      <b>{s.name}</b> <span>{s.hp} HP</span>
    </>
  )
  return (
    <div className="damage">
      <div className="thresholds">
        {bandsOf(c).map((s, i) => (
          <span key={s.name} className="th-part">
            {i > 0 && unset && <span className="th-num">–</span>}
            {i > 0 && !unset && (
              <Note
                className="th-num"
                label={`${s.name} from ${from(i)}`}
                title={s.name}
                text={`${from(i)}+ damage: ${s.hp} HP`}
                lines={
                  i === 3
                    ? [`${d.severe.value} Severe × 2`]
                    : thresholdSum(i === 1 ? d.major : d.severe)
                }
                total={from(i)}
              >
                {from(i)}
              </Note>
            )}
            {take ? (
              <button
                type="button"
                className="th-band"
                disabled={!d.hp?.value}
                aria-pressed={taken === i}
                onClick={() => take(taken === i ? null : i)}
                // The question takes the focus a frame after it opens: Escape works here too.
                onKeyDown={e => {
                  if (e.key !== 'Escape' || taken !== i) return
                  e.preventDefault()
                  take(null)
                }}
              >
                {words(s)}
              </button>
            ) : (
              <span className="th-band">{words(s)}</span>
            )}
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
  const options = hit ? optionsFor(c, d, hit.hp) : []
  const on = options.filter(o => picked.includes(o.key))
  const take = (slot: boolean, asked = band) => {
    // Another band picked while the die was in the air is another question.
    if (!hit || asked !== band) return
    const done = settleHit(c, d, hit.hp, slot, on, () => roll('1d6').total)
    play(done.patch, done.lines.join(' · ') || undefined)
    close()
  }
  const rollHit = useRoll(take)
  if (!hit) return null
  const bare = settleHit(c, d, hit.hp, false, on)
  const armored = settleHit(c, d, hit.hp, true, on)
  // An Armor Slot is offered while one is left and it would do something.
  const answers = [false, ...(armored.armor > bare.armor ? [true] : [])]
  const only = slotKind(d)
  const notes = notesFor(c, d)
  const also = [...notes.before, ...notes.after]
  const commit = (slot: boolean) =>
    throwsDice(die => settleHit(c, d, hit.hp, slot, on, die)) ? rollHit(slot, band) : take(slot)
  const pick = (o: HitOption) =>
    setPicked(
      picked.includes(o.key)
        ? picked.filter(k => k !== o.key)
        : [
            ...picked.filter(k => !o.oneOf || options.find(x => x.key === k)?.oneOf !== o.oneOf),
            o.key
          ]
    )
  const rows = (legend: string, list: HitOption[]) =>
    list.length > 0 && (
      <Opts legend={legend}>
        {list.map(o => {
          const why = picked.includes(o.key) ? null : blockedBy(c, d, o, on)
          return (
            <button
              key={o.key}
              type="button"
              className="ask-row"
              aria-pressed={picked.includes(o.key)}
              disabled={!!why}
              onClick={() => pick(o)}
            >
              <b>{o.name}</b>{' '}
              <small>
                {why ??
                  `${o.when ? `${cap(o.when)}: ${o.gives}` : cap(o.gives)}${o.stress ? ` (${stressFact(c, d)})` : ''}`}
              </small>
            </button>
          )
        })}
      </Opts>
    )
  return (
    <div className="ask-well">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the prompt from any button in it */}
      <div
        className="damage-ask"
        ref={ask}
        onKeyDown={e => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          close()
        }}
      >
        <h3>{hit.name} damage</h3>
        {answers.map(slot => (
          <button
            key={String(slot)}
            type="button"
            className={slot ? 'ask-row' : 'ask-row first'}
            onClick={() => commit(slot)}
          >
            <b>{sayHit(slot ? armored : bare)}</b>{' '}
            <small>
              {hitFacts(c, d, slot ? armored : bare)}
              {slot && only ? `, ${only} damage only` : ''}
            </small>
          </button>
        ))}
        {rows(
          'Yours to use',
          options.filter(o => !o.kind)
        )}
        {rows(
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
        <button type="button" className="lnk" data-calls-off onClick={close}>
          Cancel
        </button>
      </div>
    </div>
  )
}
