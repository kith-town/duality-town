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
import { allCharacters, updateCharacter, useCharacters } from './store'

const CAMPAIGNS = '/campaigns/'

/**
 * The GM started a session the character has not caught yet: start it on the
 * character's sheet (`sessions.ts`). Only the player's own browser does this,
 * on the character it holds.
 */
export function catchUp(tableId: string, table: TableSnapshot, characterId: string): void {
  const c = allCharacters().find(x => x.id === characterId)
  if (!c) return
  const allies = partyOf(table, table.you.accountId, { campaign: '', sheet: () => '' }).allies
  const caught = catchSession(c, derive(c), tableId, table.session ?? 0, allies)
  if (caught) updateCharacter(characterId, () => caught)
}

export function useParty(characterId: string): Party | null {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const ids =
    session.status === 'signedIn' ? tables.filter(t => t.role === 'player').map(t => t.id) : []
  const live = useTablesLive(ids)
  const found = live.find(({ state }) => {
    const table = state.table
    if (!table) return false
    const seat = table.seats.find(s => s.accountId === table.you.accountId)
    return (seat?.character as { id?: string } | null | undefined)?.id === characterId
  })
  const table = found?.state.table ?? null
  const id = found?.id ?? null
  const mine = useCharacters().find(c => c.id === characterId)
  // A session the GM started while this sheet is open, or since it was last opened. Looked at
  // again when the character changes: the account's copy may not have caught it.
  useEffect(() => {
    if (id && table) catchUp(id, table, characterId)
  }, [id, table?.session, mine])
  if (!id || !table) return null
  return partyOf(table, table.you.accountId, {
    campaign: `${CAMPAIGNS}${href.table(id)}`,
    sheet: account => `${CAMPAIGNS}${href.tablePc(id, account)}`
  })
}
