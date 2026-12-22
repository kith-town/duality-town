/**
 * A player's own seat at a live table: the character they assigned, kept in
 * step both ways. Every change to it goes to the room, and the campaign's name
 * and rules come back onto the character (`Character.campaign`), so the
 * Builder's sheet shows the campaign's rules even offline.
 *
 * Used by the campaign's table view and by the Builder's sheet of a character
 * that plays in a campaign, so the rules stay current wherever the player is.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { Character } from '../builder/character'
import { allCharacters, updateCharacter, useCharacters } from '../builder/store'
import { characterSync } from '../builder/sync'
import { type CampaignLink, sameLink } from '../campaigns/rulesets'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { sendTo, type TableState, useTable } from './socket'
import { useTables } from './tables'

/** The other device tells the room at once and its account a moment later (`lib/sync.ts`). */
const ACCOUNT_HAS_IT_MS = 2000
const MAX_WAIT_MS = 60_000

/** What leaves the browser: the character as the Builder saves it, the player's notes left out. */
export const forTable = (c: Character) => ({ ...c, play: { ...c.play, notes: '' } })

/** Put `link` on character `id`, or take it off with null, when that changes anything. */
export function stamp(id: string, link: CampaignLink | null): void {
  const c = allCharacters().find(x => x.id === id)
  if (!c || sameLink(c.campaign, link)) return
  updateCharacter(id, x => ({ ...x, campaign: link }))
}

export type PlayerSeat = {
  state: TableState
  characters: Character[]
  /** The character the room holds for this player, as it last arrived. */
  assigned: Character | null | undefined
  /** That character, when it is one of this browser's. */
  mine: Character | null
}

/** Table `id` as its player sees it (null: not signed in), with their seat kept in step. */
export function usePlayerSeat(id: string | null): PlayerSeat {
  const state = useTable(id)
  const characters = useCharacters()
  const live = state.status === 'live'
  const table = state.table
  const player = table?.you.role === 'player'
  const assigned = player
    ? (table?.seats.find(s => s.accountId === table.you.accountId)?.character as
        | Character
        | null
        | undefined)
    : undefined
  const mine = assigned ? (characters.find(c => c.id === assigned.id) ?? null) : null

  // Every change to the assigned character goes to the campaign.
  useEffect(() => {
    if (!id || !live || !mine) return
    const t = setTimeout(() => sendTo(id, { type: 'character', character: forTable(mine) }), 250)
    return () => clearTimeout(t)
  }, [id, live, mine])

  // The room holds a newer copy, marked on this player's other device: read it from the account.
  const newer = mine && assigned && assigned.updatedAt > mine.updatedAt ? assigned.updatedAt : null
  useEffect(() => {
    if (newer === null) return
    // Again, less and less often, until it is here: the other device may be slow to save it.
    let wait = ACCOUNT_HAS_IT_MS
    let t: ReturnType<typeof setTimeout>
    const read = () => {
      characterSync.refresh()
      wait = Math.min(MAX_WAIT_MS, wait * 2)
      t = setTimeout(read, wait)
    }
    t = setTimeout(read, wait)
    return () => clearTimeout(t)
  }, [newer])

  // The campaign's name and rules go onto the assigned character, and off any other.
  useEffect(() => {
    if (!id || !live || !table || !player) return
    for (const c of characters) {
      if (mine && c.id === mine.id)
        stamp(c.id, { id, table: id, name: table.name, rules: table.rules })
      else if (c.campaign?.table === id) stamp(c.id, null)
    }
  }, [id, live, table, player, mine, characters])

  return { state, characters, assigned, mine }
}

/**
 * On a Kith-linked table, the assigned character goes on the player's Kith
 * roster seat (`/api/tables/<id>/kith/character/`): best effort, unseen.
 */
export function useKithSeat(id: string, assigned: Character | null | undefined): void {
  const kithCampaign = useTables().tables.find(t => t.id === id)?.kithCampaignId
  useEffect(() => {
    if (kithCampaign === undefined || !assigned?.id) return
    void fetch(`/api/tables/${id}/kith/character/`, {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ characterId: assigned.id })
    }).catch(() => undefined)
  }, [id, kithCampaign, assigned?.id, assigned?.name])
}

/**
 * The Builder's sheet of a character that plays at table `table`: while it is
 * open and the player is signed in, marks go to the room and the campaign's
 * rules come back, as on the table view.
 */
export function SeatSync({ table }: { table: string }): null {
  const signedIn = useSyncExternalStore(
    subscribeSession,
    () => sessionState().status === 'signedIn'
  )
  usePlayerSeat(signedIn ? table : null)
  return null
}
