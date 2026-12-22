/** What a page may say before it is known who is here and what their account holds. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from './auth/session'
import type { SyncStatus } from './sync'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/** Offline the session never answers: after this the browser's own copy is the answer. */
const WAIT_MS = 4000

/** True once the wait has been long enough. */
export function useWaited(): boolean {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), WAIT_MS)
    return () => clearTimeout(timer)
  }, [])
  return waited
}

/** True until the session is known and, signed in, the account's first copy is in. */
export function useSettling(sync: SyncStatus): boolean {
  const { status } = useSession()
  const waited = useWaited()
  if (waited) return false
  return status === 'loading' || (status === 'signedIn' && (sync === 'local' || sync === 'syncing'))
}

/**
 * Whether to offer signing in: nobody is, or nothing here says otherwise while
 * the session is first asked. A browser that keeps an account's lists waits for the answer.
 */
export function useSignedOutHere(): boolean {
  const session = useSession()
  const [keeps] = useState(() => {
    try {
      return ['characters', 'campaigns'].some(
        list => localStorage.getItem(`duality.${list}.holding`) !== null
      )
    } catch {
      return false
    }
  })
  return (
    session.status === 'signedOut' || (session.status === 'loading' && !session.failed && !keeps)
  )
}
