import type { Synced } from './mergeLists'
import type { LocalChange } from './sync'

/** What one list gives `createAccountSync` (`sync.ts`) of its own. */
export type AccountSyncOptions<T extends Synced, Name extends string> = {
  /** The account's list, with its trailing slash; an item is at `<api><id>/`. */
  api: string
  /** The list's name in the account's answer. */
  listName: Name
  /**
   * The localStorage key for ids deleted on this device that the account has not
   * been told about yet. Never rename one: players' unsent deletes live under it.
   */
  deletedKey: string
  /** The localStorage key for whose copy this is, and what of it the account has (`Holding`). */
  holdingKey: string
  /** Two edits of one item, both from `base`, as one; `later` wins what both changed. */
  mergeItem?: (base: T, later: T, earlier: T) => T
  /** What the player calls one, for the sign-out warning. */
  nameOf: (item: T) => string
  /** Work still being prepared on this page; signing out waits for it before it sends. */
  settle?: () => Promise<unknown>
  /** Work on an item kept outside its record that the account does not have. */
  unsavedBeside?: (item: T) => boolean
  /** Removes what is kept beside an item's record (artwork, rolls). */
  forget?: (id: string) => void
  /** The store's list as it is now. */
  all: () => T[]
  /** An item as the account sent it, with the fields an older save lacks filled in. */
  upgrade: (item: T) => T
  /** Writes a settled list to the store, without it coming back as a local change. */
  replace: (list: T[]) => void
  onLocalChange: (listener: (change: LocalChange<T>) => void) => () => void
  /** Runs once a pull has settled and its sends have arrived. */
  afterPull?: () => Promise<void>
}
