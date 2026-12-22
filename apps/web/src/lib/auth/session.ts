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

/**
 * Each ask's number, and the newest one answered: an answer older than one
 * already settled is stale (`refreshSession`), but one whose newer ask never
 * came back still counts.
 */
let asked = 0
let answered = 0

/** Asks once; false when the Worker could not be reached. */
async function ask(): Promise<boolean> {
  const mine = ++asked
  let res: Response
  try {
    res = await fetch(AUTH_PATHS.session, { credentials: 'same-origin', cache: 'no-store' })
  } catch {
    return false
  }
  if (res.ok) {
    let account: SessionAnswer
    try {
      account = (await res.json()) as SessionAnswer
    } catch {
      // Not the Worker's answer (a proxy's page): as good as unreached.
      return false
    }
    if (mine < answered) return true
    answered = mine
    settle({ status: 'signedIn', account })
    return true
  }
  await res.text().catch(() => '')
  if (mine < answered) return true
  answered = mine
  // 401 is the answer "nobody"; anything else (a static preview with no Worker,
  // a 5xx) is treated the same, since the site works signed out.
  settle({ status: 'signedOut' })
  return true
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
 * session cookie without a page load (the Discord Activity's). False when the
 * Worker could not be reached, so what this page believes is not confirmed.
 */
export async function refreshSession(): Promise<boolean> {
  // A dropped network gets two more tries, a second apart: this ask is the one
  // that sees the new session, so it must come back.
  for (let tries = 0; tries < 3; tries++) {
    if (await ask()) return true
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  return false
}

/**
 * Ends the session; throws when the Worker could not. A Sign out control calls
 * `lib/signOut.ts` instead, which also removes this browser's copy.
 */
export async function endSession(signal: AbortSignal): Promise<void> {
  const res = await fetch(AUTH_PATHS.signOut, {
    method: 'POST',
    credentials: 'same-origin',
    signal
  })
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
