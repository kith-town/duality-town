/**
 * A signed-in visitor's list (their characters, their campaigns), kept in their account as well as
 * in this browser: the kit's `createSavedList`, the same on every game site, with this site's
 * session and its React hook. `builder/sync.ts` and `campaigns/sync.ts` each make one.
 */
import {
  createSavedList,
  type SavedItem,
  type SavedList,
  type SavedListOptions,
  type SavedStatus
} from 'kithtown/saving/browser'
import { useSyncExternalStore } from 'react'
import { refreshSession, sessionState, subscribeSession } from './auth/session'

/**
 * The `source` of a change the site makes by itself (a campaign's name put on a character, a seat
 * taken in): the player is never asked about one that met another.
 */
export const BY_SITE = 'site'

const session = {
  account: () => {
    const s = sessionState()
    return s.status === 'signedIn' ? s.account.account : null
  },
  subscribe: subscribeSession,
  refresh: refreshSession
}

export type AccountList = SavedList & {
  /** Where this device's list is kept right now. Using it starts the list. */
  useSyncStatus: () => SavedStatus
}

export function createAccountList<T extends SavedItem>(
  options: Omit<SavedListOptions<T>, 'session' | 'isAuto'>
): AccountList {
  const list = createSavedList<T>({ ...options, session, isAuto: source => source === BY_SITE })
  return {
    ...list,
    useSyncStatus: () => useSyncExternalStore(list.subscribe, list.status, () => 'local' as const)
  }
}

/** Whether the account's own list has been read: what it would not take says so too. */
export const hasAnswered = (status: SavedStatus): boolean =>
  status === 'saved' || status === 'tooLarge' || status === 'notYet' || status === 'refused'
