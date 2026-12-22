/**
 * This session's rolls at a live table: what each player rolled on their sheet,
 * newest first. The GM adds the Fear a roll gives with one press, and reads
 * here what players did with their suggestions.
 */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { useSignedOutHere } from '../lib/settling'
import type { Answer, TableRoll, TableSnapshot } from '../table/protocol'
import { sendTo, useTable } from '../table/socket'
import { useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'
import { Head } from './parts'

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export function RollFeed({
  table,
  take
}: {
  table: TableSnapshot
  /** The GM's: adds a roll's Fear. False when the table is not connected. */
  take?: (roll: TableRoll) => boolean
}) {
  const [lost, setLost] = useState(false)
  const said: ({ roll: TableRoll } | { answer: Answer })[] = [
    ...(table.rolls ?? []).map(roll => ({ roll })),
    ...(table.answers ?? []).map(answer => ({ answer }))
  ]
  const at = (x: (typeof said)[number]) => ('roll' in x ? x.roll.at : x.answer.at)
  said.sort((a, b) => at(b) - at(a))
  const nameOf = (account: string) =>
    table.seats.find(s => s.accountId === account)?.name ?? 'A player'
  return (
    <section className="rolls" aria-label="Rolls">
      <Head aside={table.rolls?.length || undefined}>Rolls</Head>
      {said.length === 0 && (
        <p className="camp-empty static">Rolls the players make on their sheets show here.</p>
      )}
      {lost && (
        <p className="live-error" role="alert">
          Not connected to the campaign. Try again in a moment.
        </p>
      )}
      <ol className="roll-feed" role="log">
        {said.map(x =>
          'answer' in x ? (
            <li key={x.answer.id}>
              <span className="roll-said">
                {nameOf(x.answer.to)}{' '}
                {x.answer.applied ? 'took your suggestion' : 'turned your suggestion down'}
              </span>
              <time dateTime={new Date(x.answer.at).toISOString()}>{time(x.answer.at)}</time>
            </li>
          ) : (
            <li key={x.roll.id} className={`tone-${x.roll.tone}`}>
              <span className="roll-said">
                <b>{x.roll.who}</b> {x.roll.label}
                <small>{x.roll.detail}</small>
              </span>
              <b className="roll-result">{x.roll.result}</b>
              {take && x.roll.fear > 0 && (
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini gold"
                    aria-label={`Add ${x.roll.fear} Fear from ${x.roll.who}’s roll`}
                    onClick={() => setLost(!take(x.roll))}
                  >
                    +{x.roll.fear} Fear
                  </button>
                </Button>
              )}
              <time dateTime={new Date(x.roll.at).toISOString()}>{time(x.roll.at)}</time>
            </li>
          )
        )}
      </ol>
    </section>
  )
}

/**
 * The GM's own look at them, on the campaign page and the run screen: nothing before players
 * join. `joined`: somebody has, so while their table is out of reach it says so.
 */
export function GmRolls({ c, joined = false }: { c: Campaign; joined?: boolean }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const { loaded } = useTables()
  const signedOut = useSignedOutHere()
  if (joined && !table)
    return (
      <section className="rolls" aria-label="Rolls">
        <Head>Rolls</Head>
        <p className="camp-empty static">
          {signedOut
            ? 'Sign in to see what your players roll.'
            : status === 'ended' || status === 'refused' || (loaded && !info)
              ? 'Not connected to your players.'
              : 'Connecting to your players…'}
        </p>
      </section>
    )
  if (!info || !table || table.seats.length === 0) return null
  // The room adds it, once for each roll, and `GmSync` brings the new total here.
  const take = (roll: TableRoll) => sendTo(info.id, { type: 'took', id: roll.id })
  return <RollFeed table={table} take={take} />
}
