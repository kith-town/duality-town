/**
 * What every tab of a campaign page keeps in view, for its GM and its players
 * alike: under the plum bar, a row with Fear and the nearest countdown, then
 * the tabs on their own line over the section they change (Jrvs, Dec 22).
 */

import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useEffect, useState } from 'react'
import { MAX_FEAR } from './campaign'
import { type Countdown, canUntick, tick, untick } from './encounter'
import { FearTrack } from './parts'

const TAB_NAMES = {
  overview: 'Overview',
  party: 'Party',
  table: 'Table',
  safety: 'Safety',
  notes: 'Notes'
} as const

/** The row and the tabs, in `<st-campaign>`'s tabs slot. */
export function CampaignTop<T extends keyof typeof TAB_NAMES>({
  tabs,
  tab,
  to,
  counts = {},
  children
}: {
  tabs: readonly T[]
  tab: T
  to: (tab: T) => string
  counts?: Partial<Record<T, number>>
  children: ReactNode
}) {
  return (
    <div slot="tabs" className="camp-top">
      <div className="camp-facts">{children}</div>
      <nav className="camp-tabs" aria-label="Campaign">
        {tabs.map(t => (
          <a
            key={t}
            className="camp-tab"
            href={to(t)}
            aria-current={t === tab ? 'page' : undefined}
          >
            {TAB_NAMES[t]}
            <small>{counts[t] || undefined}</small>
          </a>
        ))}
      </nav>
    </div>
  )
}

/** Fear as everybody sees it; with `onChange`, the GM's to spend and gain. */
export function FearBox({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <section className="camp-fact fact-fear" aria-label="Fear">
      <h2>
        Fear {value}/{MAX_FEAR}
      </h2>
      <FearTrack value={value} onChange={onChange} />
    </section>
  )
}

/** The countdown that runs out first; the earlier of two that are level. */
export const nearest = <C extends Pick<Countdown, 'value'>>(list: readonly C[]): C | undefined =>
  list.reduce<C | undefined>(
    (soonest, c) => (c.value > 0 && (!soonest || c.value < soonest.value) ? c : soonest),
    undefined
  )

/** How long a countdown just ticked stays in the box, so a second press can't land on another. */
const HOLD_MS = 4000

/** The nearest countdown, with the GM's presses to tick it and to put that back. */
export function NextCountdown<
  C extends Pick<Countdown, 'id' | 'name' | 'kind' | 'value' | 'start'> &
    Partial<Pick<Countdown, 'loop' | 'triggered'>>
>({
  list,
  onStep
}: {
  list: readonly C[] /** The GM's: one off, or the last one put back. */
  onStep?: (c: C, by: 1 | -1) => void
}) {
  const [held, setHeld] = useState<{ id: string; triggered: number } | null>(null)
  useEffect(() => {
    if (!held) return
    const timer = setTimeout(() => setHeld(null), HOLD_MS)
    return () => clearTimeout(timer)
  }, [held])
  const ticking = list.find(x => x.id === held?.id)
  // One that has run out still says so; of several, none is singled out.
  const c = ticking ?? nearest(list) ?? (list.length === 1 ? list[0] : undefined)
  // A loop goes from 1 back to its start, so the number alone would hide that it triggered.
  const cameRound =
    held && ticking && ticking.value > 0 && (ticking.triggered ?? 0) > held.triggered
  const step = (at: C, by: 1 | -1) => {
    setHeld({ id: at.id, triggered: at.triggered ?? 0 })
    onStep?.(at, by)
  }
  return (
    <section className={`camp-fact${c ? ` k-${c.kind}` : ''}`} aria-label="Next countdown">
      <h2>{c?.value === 0 ? 'Countdown' : 'Next countdown'}</h2>
      {c ? (
        <>
          <span className="cd-num" title={`${c.value} left of ${c.start}`}>
            {c.value}
          </span>
          <span className="fact-name">
            <b>{c.name}</b>
            {c.value === 0 && <small>Run out</small>}
            {cameRound && <small role="status">Triggered</small>}
          </span>
          {onStep && (
            <span className="fear-btns">
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  disabled={c.value === 0}
                  aria-label={`Take one off ${c.name}, the next countdown`}
                  onClick={() => step(c, -1)}
                >
                  −1
                </button>
              </Button>
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  disabled={!canUntick(c)}
                  aria-label={`Put one back on ${c.name}, the next countdown`}
                  onClick={() => step(c, 1)}
                >
                  +1
                </button>
              </Button>
            </span>
          )}
        </>
      ) : (
        <span className="muted">{list.length ? 'All run out' : 'None running'}</span>
      )}
    </section>
  )
}

/** The campaign's countdowns with one ticked, or put back one. */
export const stepped = (list: Countdown[], id: string, by: 1 | -1): Countdown[] =>
  list.map(c => (c.id !== id ? c : by < 0 ? tick(c) : untick(c)))
