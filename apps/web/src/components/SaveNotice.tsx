/** Where the person's work is kept, in words: under the lists, and on every page while it is not in the account. */
import type { SavedStatus } from 'kithtown/saving/browser'
import { useEffect, useState } from 'react'

export const SAVED_WHERE: Record<SavedStatus, string> = {
  local: 'saved in this browser',
  syncing: 'saving to your account…',
  saved: 'saved to your account',
  failed: 'kept in this browser: your account could not be reached',
  tooLarge: 'kept in this browser: one of them is too large for your account',
  notYet: 'kept in this browser: your account is not linked to Kith.town yet',
  refused: 'kept here, but your account did not take your last change'
}

/** How many there are and where they are kept; `why` as in `SaveNotice`. */
export const savedWhere = (count: number, sync: SavedStatus, why: string | null): string =>
  `${count} ${SAVED_WHERE[sync]}${sync === 'refused' && why ? `: ${why}` : ''}`

/** Shown only while a change is not in the account, and kept up while it is tried again. */
export function SaveNotice({
  sync,
  what,
  why
}: {
  sync: SavedStatus
  what: string
  /** What the site said, while the status is `refused`. */
  why: string | null
}) {
  const [shown, setShown] = useState<SavedStatus | null>(null)
  useEffect(() => {
    if (sync === 'syncing') return
    setShown(sync === 'local' || sync === 'saved' ? null : sync)
  }, [sync])
  return (
    <div className="save-notice" role="status">
      {shown && (
        <p>
          {shown === 'failed'
            ? 'Your last changes are in this browser only. They go to your account once it can be reached.'
            : shown === 'notYet'
              ? 'Campaigns are kept on Kith.town, so one here stays in this browser until your account is linked there. The next campaign you start links it, or says what it needs.'
              : shown === 'refused'
                ? `Your account did not take your last change${why ? `: ${why}` : '.'}`
                : `A ${what} here is too large for your account, so its changes stay in this browser. Shorter notes make it fit.`}
        </p>
      )}
    </div>
  )
}
