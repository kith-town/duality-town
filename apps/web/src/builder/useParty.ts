/**
 * The party of the character on the Builder's sheet: signed in, the sheet
 * watches every campaign its player sits at (`useTablesLive`) and finds the
 * one this character is assigned to. Null when it is in none.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { href } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import type { RollSaid, TableSnapshot } from '../table/protocol'
import { sendTo, useTablesLive } from '../table/socket'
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

/** The campaign the character plays in, once its table answers: the party, and the player's own seat. */
export function useParty(
  characterId: string
): { party: Party; id: string; table: TableSnapshot } | null {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const ids =
    session.status === 'signedIn' ? tables.filter(t => t.role === 'player').map(t => t.id) : []
  const live = useTablesLive(ids)
  const mine = useCharacters().find(c => c.id === characterId)
  const at = live.filter(({ state }) => {
    const table = state.table
    if (!table || state.status === 'ended' || state.status === 'refused') return false
    const seat = table.seats.find(s => s.accountId === table.you.accountId)
    return (seat?.character as { id?: string } | null | undefined)?.id === characterId
  })
  // Brought to two campaigns: the one whose rules the sheet carries.
  const found = at.find(t => t.id === mine?.campaign?.table) ?? at[0]
  const table = found?.state.table ?? null
  const id = found?.id ?? null
  // A session the GM started while this sheet is open, or since it was last opened. Looked at
  // again when the character changes: the account's copy may not have caught it.
  useEffect(() => {
    if (id && table) catchUp(id, table, characterId)
  }, [id, table?.session, mine])
  if (!id || !table) return null
  const party = partyOf(table, table.you.accountId, {
    campaign: `${CAMPAIGNS}${href.table(id)}`,
    sheet: account => `${CAMPAIGNS}${href.tablePc(id, account)}`
  })
  const share = (roll: RollSaid) => {
    const sent = crypto.randomUUID()
    return sendTo(id, { type: 'roll', id: sent, roll }) ? sent : null
  }
  return { party: { ...party, share, shown: (table.rolls ?? []).map(r => r.id) }, id, table }
}
