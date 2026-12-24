/** Fear, as everybody in the campaign sees it; with `onChange`, the GM's to spend and to gain. */

import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import type { CSSProperties } from 'react'
import { Track } from '../builder/marks'
import { Note } from '../builder/Note'
import { useSaid } from '../lib/useSaid'
import { clampFear, MAX_FEAR } from './campaign'

/** Two rows of six, whatever presses them. */
const ROWS = { '--n': MAX_FEAR / 2, '--n-touch': MAX_FEAR / 2 } as CSSProperties

export function Fear({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  const to = onChange && ((n: number) => onChange(clampFear(n)))
  useSaid(value, `Fear ${value} of ${MAX_FEAR}`)
  return (
    <section className="guard" aria-label="Fear">
      <div className="figure fear">
        <Note
          as="h2"
          className="num"
          label={`Fear ${value}/${MAX_FEAR}`}
          title="Fear"
          text={`The GM gains one whenever a player rolls with Fear, and spends them on GM moves and Fear Features. They carry over between sessions, ${MAX_FEAR} at most.`}
          page={47}
          href="/rules/making-moves-taking-action/#fear"
        >
          {value}
        </Note>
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
