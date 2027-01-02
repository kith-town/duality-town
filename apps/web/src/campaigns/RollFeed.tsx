/**
 * A campaign's rolls: what each player rolled on their sheet, newest first, in the kit's list, the
 * same on every site. The GM adds the Fear a roll gives with one press.
 */
import { RollList } from 'kithtown/ui/react/roll-list'
import { useState } from 'react'
import { Part } from '../builder/Part'
import { useSignedOutHere } from '../lib/settling'
import type { TableSnapshot } from '../table/protocol'
import { useRolls } from '../table/rolls'
import { sendTo, useTable } from '../table/socket'
import { useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'

export function RollFeed({
  table,
  take
}: {
  table: TableSnapshot
  /** The GM's: adds a roll's Fear. False when the table is not connected. */
  take?: (id: string) => boolean
}) {
  const [lost, setLost] = useState(false)
  const { rows, more, busy, failed, older, took } = useRolls(table, take !== undefined)
  const wrong = lost ? 'Not connected to the campaign. Try again in a moment.' : failed
  return (
    <Part name="Rolls">
      {wrong && (
        <p className="live-error" role="alert">
          {wrong}
        </p>
      )}
      <RollList
        className="roll-feed"
        rolls={rows}
        more={more}
        busy={busy}
        onStMore={() => void older()}
        onStRollAction={({ detail: { id } }) => {
          const added = take?.(id) ?? false
          setLost(!added)
          if (added) took(id)
        }}
      >
        <p className="says">What the players roll on their sheets shows here.</p>
      </RollList>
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
  return <RollFeed table={table} take={id => sendTo(info.id, { type: 'took', id })} />
}
