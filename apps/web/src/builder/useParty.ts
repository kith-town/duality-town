/**
 * The party of the character on the Builder's sheet: signed in, the sheet
 * watches every campaign its player sits at (`useTablesLive`) and finds the
 * one this character is assigned to. Null when it is in none.
 */
import { useSyncExternalStore } from 'react'
import { href } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { useTablesLive } from '../table/socket'
import { useTables } from '../table/tables'
import { type Party, partyOf } from './party'

const CAMPAIGNS = '/campaigns/'

export function useParty(characterId: string): Party | null {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const ids =
    session.status === 'signedIn' ? tables.filter((t) => t.role === 'player').map((t) => t.id) : []
  const live = useTablesLive(ids)
  for (const { id, state } of live) {
    const table = state.table
    if (!table) continue
    const me = table.you.accountId
    const seat = table.seats.find((s) => s.accountId === me)
    const assigned = (seat?.character as { id?: string } | null | undefined)?.id
    if (assigned !== characterId) continue
    return partyOf(table, me, {
      campaign: `${CAMPAIGNS}${href.table(id)}`,
      sheet: (account) => `${CAMPAIGNS}${href.tablePc(id, account)}`,
    })
  }
  return null
}
