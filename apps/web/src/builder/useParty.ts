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

/** The tables the character is brought to, once they answer: the one whose rules the sheet carries leads. */
export function useSeatedAt(characterId: string): { id: string; table: TableSnapshot }[] {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const { tables } = useTables()
  const ids =
    session.status === 'signedIn' ? tables.filter(t => t.role === 'player').map(t => t.id) : []
  const live = useTablesLive(ids)
  const mine = useCharacters().find(c => c.id === characterId)
  const at = live.flatMap(({ id, state }) => {
    const { status, table } = state
    if (!table || status === 'ended' || status === 'refused') return []
    const seat = table.seats.find(s => s.accountId === table.you.accountId)
    const brought = (seat?.character as { id?: string } | null | undefined)?.id
    return brought === characterId ? [{ id, table }] : []
  })
  const carried = (t: { id: string }) => t.id === mine?.campaign?.table
  return [...at.filter(carried), ...at.filter(t => !carried(t))]
}

/** The campaign the character plays in, once its table answers: the party, and the player's own seat. */
export function useParty(
  characterId: string
): { party: Party; id: string; table: TableSnapshot } | null {
  const at = useSeatedAt(characterId)[0]
  const table = at?.table ?? null
  const id = at?.id ?? null
  const mine = useCharacters().find(c => c.id === characterId)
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
