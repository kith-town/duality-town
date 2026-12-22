/**
 * A campaign its player joined without a character, on the finished sheet of one
 * who is in none: the way to play this one there, from where it was made.
 */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { forTable, SeatSync, stamp, useKithSeat } from '../table/seat'
import { sendTo, useTablesLive } from '../table/socket'
import { hasLeft, useTables } from '../table/tables'
import type { Character } from './character'

/** Whether the campaign the sheet carries is still one of its player's; true until the list has answered. */
export function useCarried(c: Character): boolean {
  const { loaded, tables } = useTables()
  const at = c.campaign?.table
  return !!at && (!loaded || tables.some(t => t.id === at))
}

/** A campaign its player is no longer in, left on Kith.town or by its GM's hand: its rules come off the sheet. */
export function useCampaignLeft(c: Character): void {
  const { places } = useTables()
  const at = c.campaign?.table
  const missing = !!at && places !== null && !places.has(at)
  useEffect(() => {
    if (!missing) return
    let here = true
    // Asked again first: it may be one joined in another tab since the list was read.
    void hasLeft(at).then(left => {
      if (left && here) stamp(c.id, null)
    })
    return () => {
      here = false
    }
  }, [at, missing, c.id])
}

export function SeatWaiting({ c }: { c: Character }) {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const carried = useCarried(c)
  const live = useTablesLive(
    session.status === 'signedIn' ? tables.filter(t => t.role === 'player').map(t => t.id) : []
  )
  const empty = live.flatMap(({ id, state: { status, table } }) => {
    const seat = table?.seats.find(s => s.accountId === table.you.accountId)
    return status === 'live' && table && seat && !seat.character ? [{ id, table }] : []
  })
  // At a campaign already, by what the sheet carries: that one may only be slow to answer.
  if (carried) return null
  return empty.map(({ id, table }) => {
    const name = table.name.trim() || 'Untitled campaign'
    return (
      <p key={id} className="shared-note">
        {name} is waiting for your character.{' '}
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            onClick={() => sendTo(id, { type: 'character', character: forTable(c) })}
          >
            Play {c.name || 'this one'} there
          </button>
        </Button>
      </p>
    )
  })
}

/** A character seated from its own sheet: from here on the sheet and the campaign keep in step. */
export function NewlySeated({ table, character }: { table: string; character: Character }) {
  useKithSeat(table, character)
  return <SeatSync table={table} />
}
