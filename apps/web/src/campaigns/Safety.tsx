/**
 * A campaign's Safety tab, for its GM and its players alike: the kit's
 * `<st-safety>`, the same on every site. Kith.town keeps the lines and veils, the
 * codes of conduct and the suggestions (`/api/tables/<id>/kith/safety/`,
 * `src/server/kith.ts`); the X Card's button floats on the page (`table/stop.tsx`).
 */
import { Safety, type SafetySend } from 'kithtown/kith/ui/react/safety'
import { useCallback, useSyncExternalStore } from 'react'
import { SESSION_UNKNOWN, sessionState, subscribeSession } from '../lib/auth/session'
import { useSignedOutHere, useWaited } from '../lib/settling'
import { refreshTables, useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'

type Answer = { safety?: Awaited<ReturnType<SafetySend>>; errorMessage?: string }

const AWAY = 'Kith.town can’t be reached just now: try again in a moment'

/** The Safety tab of live table `id`. */
export function TableSafety({ id, runs = false }: { id: string; runs?: boolean }) {
  // The same function while the table is the same: a new one reads again.
  const send = useCallback<SafetySend>(
    async change => {
      const res = await fetch(`/api/tables/${id}/kith/safety/`, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...(change && {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(change)
        })
      }).catch(() => null)
      const said = (await res?.json().catch(() => null)) as Answer | null | undefined
      if (!res?.ok || !said) throw new Error(said?.errorMessage ?? AWAY)
      return said.safety ?? null
    },
    [id]
  )
  return (
    <section className="camp-safety" aria-label="Safety">
      <Safety xCard runs={runs} send={send} />
    </section>
  )
}

/** The GM's: their campaign has its safety tools once it is open to players. */
export function CampaignSafety({ c }: { c: Campaign }) {
  const { loaded, error } = useTables()
  const { status } = useSyncExternalStore(subscribeSession, sessionState)
  const signedOut = useSignedOutHere()
  // Offline the session never answers, and asks again on its own.
  const unknown = useWaited() && status === 'loading' && !signedOut
  const info = useCampaignTable(c)
  if (info) return <TableSafety key={info.kithCampaignId ?? ''} id={info.id} runs />
  return (
    <section className="camp-safety" aria-label="Safety">
      {error && !signedOut ? (
        <p role="alert">
          This campaign’s safety tools can’t be reached just now.{' '}
          <button type="button" className="btn" onClick={() => void refreshTables()}>
            Try again
          </button>
        </p>
      ) : loaded || signedOut ? (
        <p className="camp-empty static">
          The X Card, lines and veils, and your code of conduct are here once you invite players.
        </p>
      ) : unknown ? (
        <p role="status">{SESSION_UNKNOWN}</p>
      ) : (
        <Safety xCard runs />
      )}
    </section>
  )
}
