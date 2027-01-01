/** What a page may say before it is known who is here and what their account holds. */
import type { SavedStatus } from 'kithtown/saving/browser'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { SESSION_UNKNOWN, sessionState, subscribeSession } from './auth/session'
import { hasAnswered } from './savedList'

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
export function useSettling(sync: SavedStatus): boolean {
  const { status } = useSession()
  const waited = useWaited()
  if (waited) return false
  return status === 'loading' || (status === 'signedIn' && (sync === 'local' || sync === 'syncing'))
}

/**
 * Why a list that looks empty may not be: who is signed in is not known, or their
 * account has not answered. Null once either has, and stays so through each retry.
 */
export function useUnreached(sync: SavedStatus, what: string): string | null {
  const session = useSession()
  const { status } = session
  const who = session.status === 'signedIn' ? session.account.account : null
  const settling = useSettling(sync)
  /** The account that has answered: another's answer says nothing of this one. */
  const [answered, setAnswered] = useState<string | null>(null)
  const answers = status === 'signedIn' && hasAnswered(sync)
  useEffect(() => {
    if (answers) setAnswered(who)
    else if (status === 'signedOut') setAnswered(null)
  }, [answers, who, status])
  if (settling || answers || (who !== null && answered === who) || status === 'signedOut')
    return null
  if (status === 'loading') return SESSION_UNKNOWN
  return `Your account can’t be reached, so ${what} here yet. Trying again…`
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
