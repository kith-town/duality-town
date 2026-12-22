/** Where the person's work is kept, in words: under the lists, and on every page while it is not in the account. */
import { useEffect, useState } from 'react'
import type { SyncStatus } from '../lib/syncStatus'

export const SAVED_WHERE: Record<SyncStatus, string> = {
  local: 'saved in this browser',
  syncing: 'saving to your account…',
  saved: 'saved to your account',
  failed: 'kept in this browser: your account could not be reached',
  tooLarge: 'kept in this browser: one of them is too large for your account',
  notLinked: 'kept in this browser: your account is not linked to Kith.town yet'
}

/** Shown only while a change is not in the account, and kept up while it is tried again. */
export function SaveNotice({ sync, what }: { sync: SyncStatus; what: string }) {
  const [shown, setShown] = useState<SyncStatus | null>(null)
  useEffect(() => {
    if (sync === 'syncing') return
    setShown(sync === 'local' || sync === 'saved' ? null : sync)
  }, [sync])
  return (
    <div className="save-notice" role="status">
      {shown && (
        <p className="notice inline">
          {shown === 'failed'
            ? 'Your last changes are in this browser only. They go to your account once it can be reached.'
            : shown === 'notLinked'
              ? 'Campaigns are kept on Kith.town, so one here stays in this browser until your account is linked there. The next campaign you start links it, or says what it needs.'
              : `A ${what} here is too large for your account, so its changes stay in this browser. Shorter notes make it fit.`}
        </p>
      )}
    </div>
  )
}
