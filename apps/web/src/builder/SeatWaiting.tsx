/**
 * A character and their campaign, as the Builder shows it: the one they are in, and one
 * their player joined without a character, on the finished sheet of one who is in none.
 */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useSyncExternalStore } from 'react'
import { href, useCampaigns } from '../campaigns/store'
import { useSyncStatus as useCampaignSync } from '../campaigns/sync'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { forTable, stamp } from '../table/seat'
import { sendTo, useTablesLive } from '../table/socket'
import { hasLeft, useTables } from '../table/tables'
import type { Character } from './character'

/** Whether the campaign the sheet carries is still one of its player's; true until the list has answered. */
export function useCarried(c: Character): boolean {
  const { loaded, tables } = useTables()
  const at = c.campaign?.table
  return !!at && (!loaded || tables.some(t => t.id === at))
}

/**
 * The campaign a character is in, as they carry it: its name and its page, the player's or, for
 * the GM's own character, the GM's. Null in none, once its player is known to have left it, and
 * where the GM's campaign isn't one of this browser's with this character in its party.
 */
export function useCampaignOf(c: Character): { name: string; href: string } | null {
  const { places, tables, away } = useTables()
  const campaigns = useCampaigns()
  // The GM's campaigns are the account's: read here too, so another device names them.
  useCampaignSync()
  const at = c.campaign
  if (!at) return null
  if (at.table) {
    // `places` is null until the list has been read; a campaign put away is in it, but not in `tables`.
    if (places !== null && !tables.some(t => t.id === at.table)) return null
  } else {
    const mine = campaigns.find(x => x.id === at.id && !away.includes(x.id))
    if (!mine?.party.some(m => m.characterId === c.id)) return null
  }
  return {
    name: at.name.trim() || 'Untitled campaign',
    href: at.table ? href.table(at.table) : href.campaign(at.id)
  }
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
      <p key={id} className="suggestion">
        {name} is waiting for your character.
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
