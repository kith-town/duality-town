/** Where what is on this device stands with the account (`./sync.ts`). */
export type SyncStatus =
  /** Signed out: this browser only. */
  | 'local'
  | 'syncing'
  | 'saved'
  /** Signed in, but a send did not arrive; it is tried again with a growing pause. */
  | 'failed'
  /** Something here is larger than the account takes, so it stays in this browser alone. */
  | 'tooLarge'
  /** The account won't take a campaign here until it is linked to Kith.town; tried again like `failed`. */
  | 'notLinked'
