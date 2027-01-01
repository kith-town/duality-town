/**
 * This session's rolls at a live table: what each player rolled on their sheet,
 * newest first. The GM adds the Fear a roll gives with one press.
 */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { Part } from '../builder/Part'
import { useSignedOutHere } from '../lib/settling'
import type { TableRoll, TableSnapshot } from '../table/protocol'
import { sendTo, useTable } from '../table/socket'
import { useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const Time = ({ at }: { at: number }) => (
  <time dateTime={new Date(at).toISOString()}>{time(at)}</time>
)

/** The button goes once its Fear is in: on to the next roll that gives some, or the list's name. */
function toNextFear(button: HTMLElement) {
  const next = [...(button.closest('ol')?.querySelectorAll<HTMLElement>('button') ?? [])]
  const at = next.indexOf(button)
  const other = next[at + 1] ?? next[at - 1]
  if (other) other.focus()
  else {
    const name = button.closest('section')?.querySelector<HTMLElement>('h1, h2, h3')
    if (name) name.tabIndex = -1
    name?.focus({ preventScroll: true })
  }
}

export function RollFeed({
  table,
  take
}: {
  table: TableSnapshot
  /** The GM's: adds a roll's Fear. False when the table is not connected. */
  take?: (roll: TableRoll) => boolean
}) {
  const [lost, setLost] = useState(false)
  const said = [...(table.rolls ?? [])].sort((a, b) => b.at - a.at)
  return (
    <Part name="Rolls" of={said.length > 0 && 'newest first'}>
      {said.length === 0 && (
        <p className="says">What the players roll on their sheets shows here.</p>
      )}
      {lost && (
        <p className="live-error" role="alert">
          Not connected to the campaign. Try again in a moment.
        </p>
      )}
      <div role="log">
        <ol className="offers roll-feed">
          {said.map(roll => (
            <li key={roll.id} className={`tone-${roll.tone}`}>
              <span>
                <b>{roll.who}</b> {roll.label}
                <small>
                  <Time at={roll.at} />
                  {roll.detail && `, ${roll.detail}`}
                </small>
              </span>
              <span className="roll-end">
                <b className="roll-result">{roll.result}</b>
                {take && roll.fear > 0 && (
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini"
                      aria-label={`Add ${roll.fear} Fear from ${roll.who}’s roll`}
                      onClick={e => {
                        const button = e.currentTarget
                        if (take(roll)) {
                          setLost(false)
                          toNextFear(button)
                        } else setLost(true)
                      }}
                    >
                      +{roll.fear} Fear
                    </button>
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Part>
  )
}

/**
 * The GM's own look at them, on the campaign page: nothing before players join. `joined`: somebody has, so while their table is out of reach it says so.
 */
export function GmRolls({ c, joined = false }: { c: Campaign; joined?: boolean }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const { loaded } = useTables()
  const signedOut = useSignedOutHere()
  if (joined && !table)
    return (
      <Part name="Rolls">
        <p className="says">
          {signedOut
            ? 'Sign in to see what your players roll.'
            : status === 'ended' || status === 'refused' || (loaded && !info)
              ? 'Not connected to your players.'
              : 'Connecting to your players…'}
        </p>
      </Part>
    )
  if (!info || !table || table.seats.length === 0) return null
  // The room adds it, once for each roll, and `GmSync` brings the new total here.
  const take = (roll: TableRoll) => sendTo(info.id, { type: 'took', id: roll.id })
  return <RollFeed table={table} take={take} />
}
