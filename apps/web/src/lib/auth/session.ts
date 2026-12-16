/**
 * The site's session, as the Worker keeps it (`src/server/auth/`): an HttpOnly
 * cookie this code never sees, and who it signs in, from `/auth/session`.
 * One store for the header, the builder and Campaigns.
 */

import { inActivityFrame } from 'kithtown/worker/activity/browser'
import type { SessionAnswer } from './paths'
import { AUTH_PATHS, signInFor } from './paths'

export type SessionState =
  /** Not answered yet, or the Worker could not be reached. */
  { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; account: SessionAnswer }

let state: SessionState = { status: 'loading' }
let started = false
const listeners = new Set<() => void>()

function settle(next: SessionState): void {
  state = next
  for (const listener of listeners) listener()
}

/** The newest ask: an older answer that arrives after it is stale (`refreshSession`). */
let asked = 0

async function ask(): Promise<void> {
  const mine = ++asked
  let res: Response
  try {
    res = await fetch(AUTH_PATHS.session, { credentials: 'same-origin', cache: 'no-store' })
  } catch {
    return
  }
  if (res.ok) {
    const account = (await res.json()) as SessionAnswer
    if (mine === asked) settle({ status: 'signedIn', account })
    return
  }
  await res.text().catch(() => '')
  if (mine !== asked) return
  // 401 is the answer "nobody"; anything else (a static preview with no Worker,
  // a 5xx) is treated the same, since the site works signed out.
  settle({ status: 'signedOut' })
}

function start(): void {
  if (started || typeof window === 'undefined') return
  started = true
  void ask()
  window.addEventListener('online', () => {
    if (state.status === 'loading') void ask()
  })
}

export function subscribeSession(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const sessionState = (): SessionState => state

/** The sign-in address that comes back to the page as it is now. */
export function signInHref(): string {
  const here = `${window.location.pathname}${window.location.search}${window.location.hash}`
  return signInFor(here, window.location.hostname)
}

/** Off to sign in (with Kith on duality.town), and back to the page the press was on. */
export function signIn(): void {
  // In the Discord Activity's frame Discord signs the player in, and a page
  // loaded into the frame would end the Activity (`campaigns/activity/`).
  if (inActivityFrame(window.location.hostname)) return
  window.location.assign(signInHref())
}

/**
 * Asks the Worker again who is signed in: after a sign-in that set the
 * session cookie without a page load (the Discord Activity's).
 */
export function refreshSession(): Promise<void> {
  return ask()
}

/** Ends the session; throws when the Worker could not. */
export async function signOut(): Promise<void> {
  const res = await fetch(AUTH_PATHS.signOut, { method: 'POST', credentials: 'same-origin' })
  if (!res.ok) throw new Error(`sign-out answered ${res.status}`)
  settle({ status: 'signedOut' })
}

/**
 * Deletes the account and everything it holds, then signs out here. Throws
 * when the Worker refused or could not be reached, with its reason when it gave one.
 */
export async function deleteAccount(): Promise<void> {
  const res = await fetch(AUTH_PATHS.deleteAccount, { method: 'POST', credentials: 'same-origin' })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { errorMessage?: string }
    // Signed out already (the session lapsed): the page offers sign-in instead.
    if (res.status === 401) settle({ status: 'signedOut' })
    throw new Error(body.errorMessage ?? `delete-account answered ${res.status}`)
  }
  settle({ status: 'signedOut' })
}
