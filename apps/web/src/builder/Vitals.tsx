/** The sheet's fight controls: the compact bar's steppers and the damage threshold rail. */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { has } from '../campaigns/rulesets'
import type { Character, Derived } from './character'
import { Calc, working } from './marks'
import type { PlayFn } from './Sheet'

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

/**
 * The threshold rail. Pick the damage you took; the rail then asks whether an
 * Armor Slot drops it one step, and only then marks Hit Points.
 */
export function DamageRail({ c, d, play }: { c: Character; d: Derived; play: PlayFn }) {
  const [taken, setTaken] = useState<number | null>(null)
  const hpMax = d.hp?.value ?? 0
  const armorLeft = d.armorScore.value - c.play.armor
  // Massive damage (SRD p.50, optional): twice the Severe threshold marks 4 HP.
  const massive = has(c.campaign?.rules, 'core.massive')
  const bands = massive ? [...SEVERITY, { name: 'Massive', hp: 4 } as const] : SEVERITY
  const hit = taken === null ? undefined : bands[taken]
  const lower = taken === null ? undefined : bands[taken - 1]
  const mark = (hp: number, armor: number) => {
    // Severe damage drops a Martial Artist out of a stance (SRD p.13).
    const severe = hp >= 3 && d.stance ? { stance: null } : {}
    play({ hp: Math.min(hpMax, c.play.hp + hp), armor: c.play.armor + armor, ...severe })
    setTaken(null)
  }
  const ask = useRef<HTMLDivElement>(null)
  // The prompt floats over the tracks, so nothing below it moves. Focus goes to its first answer.
  useEffect(() => {
    if (taken !== null) ask.current?.querySelector('button')?.focus()
  }, [taken])
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the prompt from any button in it
    <div className="damage" onKeyDown={e => e.key === 'Escape' && setTaken(null)}>
      <div className="thresholds">
        {bands.map((s, i) => (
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
                disabled={hpMax === 0}
                aria-pressed={taken === i}
                onClick={() => setTaken(taken === i ? null : i)}
              >
                <b>{s.name}</b>
                <span>mark {s.hp} HP</span>
              </button>
            </Button>
          </span>
        ))}
      </div>
      {hit && (
        <div className="damage-ask" ref={ask}>
          <b>{hit.name} damage.</b>
          <Button native>
            <button type="button" className="btn" onClick={() => mark(hit.hp, 0)}>
              Mark {hit.hp} HP
            </button>
          </Button>
          {armorLeft > 0 && (
            <Button native variant="quiet">
              <button type="button" className="btn ghost" onClick={() => mark(lower?.hp ?? 0, 1)}>
                Mark an Armor Slot: {lower ? `${lower.name}, ${lower.hp} HP` : 'no HP'}
              </button>
            </Button>
          )}
          <Button native size="sm">
            <button type="button" className="mini" onClick={() => setTaken(null)}>
              Cancel
            </button>
          </Button>
        </div>
      )}
    </div>
  )
}
