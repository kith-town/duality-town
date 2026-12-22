/**
 * What a class counts for itself (Favor, Focus, the Unstoppable Die), in half a line beside the
 * Hope feature. The feature's own card, below, still has its rules and everything it does.
 */
import { Button } from 'kithtown/ui/react/button'
import { counterFor } from './abilities'
import type { Desk } from './desk'
import { heldFeatures } from './party'

const COUNTED = ['Unstoppable', 'Slayer', 'Stance Fighter', 'Favor', 'Strange Patterns']

export function ClassResource({ desk }: { desk: Desk }) {
  const { c, d, deal } = desk
  const held = heldFeatures(d)
  const prayer = held.find(f => f.name === 'Prayer Dice')
  const counted = held.flatMap(f => {
    const counter = COUNTED.includes(f.name) ? counterFor(f, deal.x) : null
    return counter ? [{ ...f, counter }] : []
  })
  if (!prayer && !counted.length) return null
  return (
    <div className="class-res">
      {prayer && (
        <div className="vr-cell vr-meter">
          <span className="vr-label">Prayer Dice</span>
          <span className="res-val">
            {!c.play.prayer ? (
              <small>Not rolled yet</small>
            ) : c.play.prayer.length ? (
              <b>{c.play.prayer.join(' · ')}</b>
            ) : (
              <small>All spent</small>
            )}
          </span>
        </div>
      )}
      {counted.map(({ owner, name, counter: { label, max, min, start } }) => {
        const top = max ?? Number.POSITIVE_INFINITY
        const value = Math.max(min, Math.min(top, deal.counters[owner] ?? start))
        // A number chosen after a rest is read here and set on its card.
        const chosen = min > 0
        const step = (n: number, does: string) => (
          <Button native>
            <button
              type="button"
              disabled={value + n < min || value + n > top}
              aria-label={`${label}: one ${does}`}
              onClick={() => deal.setCounter(owner, value + n)}
            >
              {n < 0 ? '−' : '+'}
            </button>
          </Button>
        )
        return (
          <div key={owner} className="vr-cell vr-meter">
            <span className="vr-label">{chosen ? name : label}</span>
            {chosen ? (
              <span className="res-val">
                <b>{value}</b>
              </span>
            ) : (
              <span className="stepper">
                {step(-1, 'fewer')}
                <span className="stepper-val">
                  <b>{max === null ? value : `${value}/${max}`}</b>
                </span>
                {step(1, 'more')}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
