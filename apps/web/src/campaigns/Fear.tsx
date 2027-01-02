/** Fear, as everybody in the campaign sees it; with `onChange`, the GM's to spend and to gain. */

import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { type CSSProperties, type ReactNode, useId, useState } from 'react'
import { Track } from '../builder/marks'
import { Note } from '../builder/Note'
import { PhoneRow } from '../builder/PhoneTop'
import { useSaid } from '../lib/useSaid'
import { clampFear } from './campaign'
import { MAX_FEAR } from './encounter'

/** Two rows of six, whatever presses them. */
const ROWS = { '--n': MAX_FEAR / 2, '--n-touch': MAX_FEAR / 2 } as CSSProperties

const says = (value: number) => `Fear ${value} of ${MAX_FEAR}`

/** The number, which says what Fear is. */
const Figure = ({ value, children }: { value: number; children?: ReactNode }) => (
  <Note
    as="h2"
    className="num"
    label={`Fear ${value}/${MAX_FEAR}`}
    title="Fear"
    text="The GM gains Fear whenever a player rolls with Fear and can spend Fear at any time to make or enhance a GM move or to use a Fear Feature. The GM can have up to 12 Fear at one time. Fear carries over between sessions."
    page={47}
    href="/rules/making-moves-taking-action/#fear"
  >
    {value}
    {children}
  </Note>
)

export function Fear({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  const to = onChange && ((n: number) => onChange(clampFear(n)))
  useSaid(value, says(value))
  return (
    <section className="guard" aria-label="Fear">
      <div className="figure fear">
        <Figure value={value} />
        <span className="figure-name">Fear</span>
      </div>
      <div className="vital">
        <div className="vital-marks" style={ROWS}>
          <Track kind="fear" label="Fear" value={value} max={MAX_FEAR} onChange={to} />
        </div>
        {to && (
          <div className="fear-btns">
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                aria-label="Spend a Fear"
                {...pressable(value === 0, () => to(value - 1))}
              >
                Spend
              </button>
            </Button>
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                aria-label="Gain a Fear"
                {...pressable(value === MAX_FEAR, () => to(value + 1))}
              >
                Gain
              </button>
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

/** The same on a phone, in the row under the tabs. `rests` opens under it. */
export function FearRow({
  value,
  onChange,
  rests
}: {
  value: number
  onChange?: (n: number) => void
  rests?: ReactNode
}) {
  const to = onChange && ((n: number) => onChange(clampFear(n)))
  const [resting, setResting] = useState(false)
  const panel = useId()
  useSaid(value, says(value))
  return (
    <PhoneRow>
      <section className="ph-fear" aria-label="Fear">
        <Figure value={value}>
          <span className="of" aria-hidden="true">
            of {MAX_FEAR} <span className="figure-name">Fear</span>
          </span>
        </Figure>
        {to && (
          <span className="ph-acts">
            <button
              type="button"
              aria-label="Spend a Fear"
              {...pressable(value === 0, () => to(value - 1))}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Gain a Fear"
              {...pressable(value === MAX_FEAR, () => to(value + 1))}
            >
              +
            </button>
            {rests && (
              <button
                type="button"
                className="word"
                aria-expanded={resting}
                aria-controls={panel}
                onClick={() => setResting(!resting)}
              >
                Rest
              </button>
            )}
          </span>
        )}
      </section>
      {rests && (
        <div id={panel} className="ph-open" hidden={!resting}>
          {rests}
        </div>
      )}
    </PhoneRow>
  )
}
