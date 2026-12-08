/**
 * The party of the character on the Builder's sheet: signed in, the sheet
 * watches every campaign its player sits at (`useTablesLive`) and finds the
 * one this character is assigned to. Null when it is in none.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { href } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import type { TableSnapshot } from '../table/protocol'
import { useTablesLive } from '../table/socket'
import { useTables } from '../table/tables'
import { derive } from './character'
import { type Party, partyOf } from './party'
import { catchSession } from './sessions'
import { updateCharacter } from './store'

const CAMPAIGNS = '/campaigns/'

/**
 * The GM started a session the character has not caught yet: start it on the
 * character's sheet (`sessions.ts`). Only the player's own browser does this,
 * on the character it holds.
 */
export function catchUp(tableId: string, table: TableSnapshot, characterId: string): void {
  const allies = partyOf(table, table.you.accountId, { campaign: '', sheet: () => '' }).allies
  updateCharacter(
    characterId,
    (c) => catchSession(c, derive(c), tableId, table.session ?? 0, allies) ?? c,
  )
}

export function useParty(characterId: string): Party | null {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const ids =
    session.status === 'signedIn' ? tables.filter((t) => t.role === 'player').map((t) => t.id) : []
  const live = useTablesLive(ids)
  const found = live.find(({ state }) => {
    const table = state.table
    if (!table) return false
    const seat = table.seats.find((s) => s.accountId === table.you.accountId)
    return (seat?.character as { id?: string } | null | undefined)?.id === characterId
  })
  const table = found?.state.table ?? null
  const id = found?.id ?? null
  // A session the GM started while this sheet is open, or since it was last opened.
  useEffect(() => {
    if (id && table) catchUp(id, table, characterId)
  }, [id, table?.session, characterId])
  if (!id || !table) return null
  return partyOf(table, table.you.accountId, {
    campaign: `${CAMPAIGNS}${href.table(id)}`,
    sheet: (account) => `${CAMPAIGNS}${href.tablePc(id, account)}`,
  })
}
