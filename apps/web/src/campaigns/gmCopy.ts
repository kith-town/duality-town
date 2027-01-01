/**
 * A player's sheet as their campaign's GM edits it (`server/gmSheets.ts`): the kit's `createGmCopy`,
 * held for as long as the sheet is open. While it is, the sheet's own writes to that character go
 * there (`builder/store.ts`), never into the GM's list.
 */
import { createGmCopy, type GmCopy, type GmCopyState } from 'kithtown/saving/browser'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { type Character, clampPlay, upgrade } from '../builder/character'
import { mergeCharacter } from '../builder/mergeCharacter'
import { holdGmCopy } from '../builder/store'

const NONE: GmCopyState<Character> = { item: null, edits: [], status: 'loading' }
/** When a character the account does not have is asked for again. */
const AGAIN_MS = [2_000, 8_000, 30_000]
const never = () => () => {}

/**
 * The GM's copy of the character `held` that `account` plays at `table`; `on`: whoever is asking
 * runs it. Read again whenever the room has a newer one.
 */
export function useGmCopy(
  table: string,
  account: string,
  held: Character | null,
  on: boolean
): GmCopyState<Character> {
  const [copy, setCopy] = useState<GmCopy<Character> | null>(null)
  const id = on ? held?.id : undefined
  // Counted for the sheet it is about, so the next one starts afresh.
  const sheet = `${table}:${account}:${id}`
  const [asked, setAsked] = useState({ sheet, tries: 0 })
  const tries = asked.sheet === sheet ? asked.tries : 0
  useEffect(() => {
    if (id === undefined) return
    const made = createGmCopy<Character>({
      api: `/api/tables/${table}/sheets/${encodeURIComponent(account)}/`,
      id,
      // As everybody but the player has it: without their notes.
      upgrade,
      settle: clampPlay,
      mergeItem: mergeCharacter
    })
    const letGo = holdGmCopy(id, made)
    setCopy(made)
    const leave = () => void made.send()
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      letGo()
      made.close()
      setCopy(null)
    }
  }, [table, account, id, tries])
  const at = held?.updatedAt ?? 0
  useEffect(() => {
    if (copy && at >= (copy.state().item?.updatedAt ?? 0)) void copy.refresh()
  }, [copy, at])
  const state = useSyncExternalStore(
    copy?.subscribe ?? never,
    copy?.state ?? (() => NONE),
    () => NONE
  )
  // The room hears of a new character before the player's account does.
  const early = state.status === 'gone' && tries < AGAIN_MS.length
  useEffect(() => {
    if (!early) return
    const timer = setTimeout(() => setAsked({ sheet, tries: tries + 1 }), AGAIN_MS[tries])
    return () => clearTimeout(timer)
  }, [early, sheet, tries])
  return state
}
