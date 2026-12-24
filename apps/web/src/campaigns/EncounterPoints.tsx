/** What an encounter is worth: its PCs, its tier and its Battle Points, beside the page or in a phone's row. */
import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState } from 'react'
import { Note } from '../builder/Note'
import { PhoneRow } from '../builder/PhoneTop'
import { Facets } from '../lib/Facets'
import type { Encounter } from './campaign'
import type { Budget, Choices } from './encounter'
import { Check } from './parts'

type Patch = (p: Partial<Encounter>) => void

export const over = (b: Budget) => b.left < 0
export const leftOf = (b: Budget) =>
  `${Math.abs(b.left)} Battle Points ${over(b) ? 'over' : 'left'}`

/** A phone's row: each number opens what changes it. */
export function EncounterRow({
  e,
  b,
  dials,
  points
}: {
  e: Encounter
  b: Budget
  dials: { PCs: ReactNode; Tier: ReactNode }
  points: ReactNode
}) {
  const [open, setOpen] = useState<'PCs' | 'Tier' | 'points' | null>(null)
  const cell = (key: 'PCs' | 'Tier' | 'points', children: ReactNode, className?: string) => (
    <button
      type="button"
      className={className}
      aria-expanded={open === key}
      onClick={() => setOpen(open === key ? null : key)}
    >
      {children}
    </button>
  )
  return (
    <PhoneRow>
      {/* biome-ignore lint/a11y/useSemanticElements: numbers to read and press, not a form's group */}
      <div className="ph-nums three" role="group" aria-label="The fight in numbers">
        {cell(
          'PCs',
          <>
            <b>{e.partySize}</b> PCs
          </>
        )}
        {cell(
          'Tier',
          <>
            <b>{e.tier}</b> Tier
          </>
        )}
        {cell(
          'points',
          <>
            <b>{Math.abs(b.left)}</b> <span className="sr-only">Battle Points</span>{' '}
            <LeftOrOver b={b} />
          </>,
          over(b) ? 'ph-over' : undefined
        )}
      </div>
      {open && (
        <div className="ph-open">
          {open === 'points' ? points : <div className="ph-dial">{dials[open]}</div>}
        </div>
      )}
    </PhoneRow>
  )
}

/** "left", or with a mark of its own "over". */
const LeftOrOver = ({ b }: { b: Budget }) => (
  <span className="left-over">
    {over(b) && (
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path
          d="M8 1.8 15 14H1ZM8 6.2V9.8M8 11.4V12.6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    )}
    {over(b) ? 'over' : 'left'}
  </span>
)

/** A number the GM sets, over its name. */
export function Dial({
  name,
  says,
  value,
  max,
  less,
  more,
  onChange
}: {
  name: string
  says?: string | undefined
  value: number
  max: number
  less: string
  more: string
  onChange: (n: number) => void
}) {
  return (
    <div className="figure">
      <span className="stepper">
        <button
          type="button"
          aria-label={less}
          {...pressable(value <= 1, () => onChange(value - 1))}
        >
          −
        </button>
        <b className="num">{value}</b>
        <button
          type="button"
          aria-label={more}
          {...pressable(value >= max, () => onChange(value + 1))}
        >
          +
        </button>
      </span>
      <span className="figure-name">
        {name}
        {says && <small>{says}</small>}
      </span>
    </div>
  )
}

/** What there is to spend, a mark to a point: gold once spent, red over what there is. */
export function Points({
  b,
  heavy
}: {
  b: Budget
  /** A Bruiser, Horde, Leader or Solo is in it: the point for having none is gone. */
  heavy: boolean
}) {
  return (
    <section className="guard" aria-label="Battle Points">
      <div className={over(b) ? 'figure points over' : 'figure points'}>
        <Note
          className="num"
          label={leftOf(b)}
          title="Battle Points"
          text={
            <>
              <p>
                A fair fight spends about all of these. Each type of adversary has its own cost.
              </p>
              {heavy && (
                <p>
                  A fight with no Bruisers, Hordes, Leaders or Solos gets one more. This one has one
                  of those, so that point is gone.
                </p>
              )}
            </>
          }
          lines={b.working}
          total={b.total}
          page={94}
          href="/rules/adversaries-and-environments/#building-balanced-encounters"
        >
          {Math.abs(b.left)}
        </Note>
        <span className="figure-name">
          <LeftOrOver b={b} />
        </span>
      </div>
      <div className="vital">
        <div className="vital-name">
          <h2>Battle Points</h2>
          <span className="of">
            {b.spent} of {b.total} spent
          </span>
        </div>
        <div
          className="bp-bar"
          role="img"
          aria-label={`${b.spent} of ${b.total} Battle Points spent`}
        >
          {Array.from({ length: Math.max(b.spent, b.total) }, (_, i) => (
            <i key={i} className={i >= b.total ? 'over' : i < b.spent ? 'on' : undefined} />
          ))}
        </div>
        {over(b) && <p className="says enc-warn">Drop an adversary, or accept a harder fight.</p>}
      </div>
    </section>
  )
}

const PACES: [pace: Choices['pace'], name: string, points: string][] = [
  ['easier', 'Easier', '−1'],
  ['standard', 'Standard', ''],
  ['harder', 'Harder', '+2']
]

/** What changes the points: the GM's own choices, then what follows from who is in the fight. */
export function Adjust({ b, e, patch }: { b: Budget; e: Encounter; patch: Patch }) {
  const choose = (p: Partial<Choices>) => patch({ choices: { ...e.choices, ...p } })
  return (
    <div className="adjust">
      <h2 className="adjust-name">Difficulty</h2>
      <Facets label="Difficulty">
        {PACES.map(([pace, name, points]) => (
          <Button native size="sm" key={pace}>
            <button
              type="button"
              className="facet"
              aria-pressed={e.choices.pace === pace}
              onClick={() => choose({ pace })}
            >
              {name}
              {points && <small>{points}</small>}
            </button>
          </Button>
        ))}
      </Facets>
      <Check checked={e.choices.damageBoost} onChange={damageBoost => choose({ damageBoost })}>
        Adversaries deal +1d4 (or +2) damage, costs 2 points
      </Check>
      {b.adjustments
        .filter(a => a.auto)
        .map(a => (
          <p key={a.key} className="adj-row">
            {a.label}{' '}
            <span className="of">
              {a.value > 0 ? '+' : '−'}
              {Math.abs(a.value)}
            </span>
          </p>
        ))}
    </div>
  )
}
