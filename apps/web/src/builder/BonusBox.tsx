/** The Bonuses box on the sheet: numbers the player sets by hand (`handBonus.ts`). */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import type { Desk } from './desk'
import {
  bonusMarks,
  HAND_STATS,
  type HandBonus,
  type HandStat,
  MAX_BONUS,
  MAX_BONUSES,
  MAX_WHY
} from './handBonus'
import { signed } from './stats'
import { newId } from './store'

const STATS = Object.entries(HAND_STATS) as [HandStat, string][]

export function BonusBox({ desk: { c, readOnly, play } }: { desk: Desk }) {
  const list = c.play.bonuses
  const [stat, setStat] = useState<HandStat | ''>('')
  const [value, setValue] = useState(1)
  const [why, setWhy] = useState('')
  if (readOnly && !list.length) return null
  const put = (bonuses: HandBonus[]) => play(bonusMarks(c, bonuses))
  const step = (n: number) => {
    const next = value + n
    // Nought is no bonus: the steps go past it.
    setValue(next === 0 ? n : Math.max(-MAX_BONUS, Math.min(MAX_BONUS, next)))
  }
  return (
    <section className={`box vcard bonuses${list.length ? '' : ' none'}`} aria-label="Bonuses">
      <div className="box-label">Bonuses</div>
      <div className="vcard-body">
        {list.length > 0 && (
          <ul>
            {list.map(b => (
              <li key={b.id}>
                <span>
                  <b>
                    {signed(b.value)} {HAND_STATS[b.stat]}
                  </b>
                  {b.why && ` ${b.why}`}
                </span>
                {!readOnly && (
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini"
                      aria-label={`Remove ${signed(b.value)} ${HAND_STATS[b.stat]}`}
                      onClick={() => put(list.filter(x => x.id !== b.id))}
                    >
                      ×
                    </button>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!readOnly && list.length < MAX_BONUSES && (
          <form
            className="inv-add"
            aria-label="Add a bonus"
            onSubmit={e => {
              e.preventDefault()
              if (!stat) return
              put([...list, { id: newId(), stat, value, why: why.trim() }])
              setStat('')
              setValue(1)
              setWhy('')
            }}
          >
            <select
              aria-label="Add a bonus to"
              value={stat}
              onChange={e => setStat(e.target.value as HandStat | '')}
            >
              <option value="">Add a bonus…</option>
              {STATS.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            {stat && (
              <>
                <div className="inv-row">
                  <span className="inv-count">
                    <Button native>
                      <button
                        type="button"
                        aria-label="Lower"
                        disabled={value <= -MAX_BONUS}
                        onClick={() => step(-1)}
                      >
                        −
                      </button>
                    </Button>
                    <output aria-label="Bonus">{signed(value)}</output>
                    <Button native>
                      <button
                        type="button"
                        aria-label="Raise"
                        disabled={value >= MAX_BONUS}
                        onClick={() => step(1)}
                      >
                        +
                      </button>
                    </Button>
                  </span>
                  <Button native size="sm">
                    <button type="submit" className="mini">
                      Add
                    </button>
                  </Button>
                </div>
                <input
                  className="inv-in"
                  value={why}
                  placeholder="What it is from (optional)"
                  aria-label="What it is from"
                  maxLength={MAX_WHY}
                  onChange={e => setWhy(e.target.value)}
                />
              </>
            )}
          </form>
        )}
      </div>
    </section>
  )
}
