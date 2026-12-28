/**
 * The site's session, as the Worker keeps it (`src/server/auth/`): an HttpOnly
 * cookie this code never sees, and who it signs in, from `/auth/session`.
 * One store for the header, the builder and Campaigns.
 */

import type { SessionAnswer } from './paths'
import { AUTH_PATHS, SIGN_IN_PAGES, signInFor } from './paths'

export type SessionState =
  /** Not known: not answered yet, or (`failed`) the Worker could not say, and is being asked again. */
  | { status: 'loading'; failed?: true }
  | { status: 'signedOut' }
  | { status: 'signedIn'; account: SessionAnswer }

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
/** Set while a session believed so far could not be confirmed ({@link refreshSession}). */
let unsure = false
let retry: ReturnType<typeof setTimeout> | undefined

/** Who is signed in is known, so nothing goes on asking. */
function settled(next: SessionState): void {
  unsure = false
  clearTimeout(retry)
  settle(next)
}

/** An ask with no answer by then has failed. */
const ASK_TIMEOUT_MS = 10_000

/** Asks once; false when who is signed in is still not known: unreached, a Worker in trouble, or an answer from before a change. */
async function ask(): Promise<boolean> {
  const mine = ++asked
  let res: Response
  try {
    res = await fetch(AUTH_PATHS.session, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
    })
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
    if (mine < answered) return !unsure
    answered = mine
    settled({ status: 'signedIn', account })
    return true
  }
  await res.text().catch(() => '')
  // 401 is the answer "nobody", and 404 a static preview with no Worker to sign
  // in to. Anything else (a 5xx) leaves it unknown, never signed out.
  if (res.status !== 401 && res.status !== 404) return false
  if (mine < answered) return !unsure
  answered = mine
  settled({ status: 'signedOut' })
  return true
}

const FIRST_RETRY_MS = 1000
const SLOWEST_RETRY_MS = 30_000

/** A tab nobody is looking at waits for its return. */
function askAgain(wait: number): void {
  if (typeof document === 'undefined' || document.visibilityState === 'hidden') return
  askUntilAnswered(wait)
}

/** Asks until someone answers, each wait twice the last. */
function askUntilAnswered(wait = FIRST_RETRY_MS): void {
  if (state.status !== 'loading' && !unsure) return
  clearTimeout(retry)
  void ask().then(known => {
    if (!known && state.status === 'loading' && !state.failed)
      settle({ status: 'loading', failed: true })
    if (known) return
    clearTimeout(retry)
    retry = setTimeout(askAgain, wait, Math.min(wait * 2, SLOWEST_RETRY_MS))
  })
}

function start(): void {
  if (started || typeof window === 'undefined') return
  started = true
  askUntilAnswered()
  // Drawn ahead of a click (the speculation rules, Base.astro): who was signed in then may not be now.
  document.addEventListener('prerenderingchange', () => void refreshSession(), { once: true })
  window.addEventListener('online', () => askUntilAnswered())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') askUntilAnswered()
  })
}

export function subscribeSession(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** What a page that needs to know who is signed in says when that can't be told. */
export const SESSION_UNKNOWN = 'Duality.town can’t tell who is signed in right now. Trying again…'

export const sessionState = (): SessionState => state

/** The sign-in address that comes back to the page as it is now. */
export function signInHref(): string {
  return signInFor(comesBackTo() ?? '/', window.location.hostname)
}

/** Create account's address, whose sign-up comes back to the page as it is now. */
export function signUpHref(): string {
  const to = comesBackTo()
  return to === null ? SIGN_IN_PAGES.signUp : `${SIGN_IN_PAGES.signUp}?to=${encodeURIComponent(to)}`
}

/** This page; from one of the sign-in pages, wherever that one was going, if anywhere. */
function comesBackTo(): string | null {
  const { pathname, search, hash } = window.location
  return Object.values<string>(SIGN_IN_PAGES).includes(pathname)
    ? new URLSearchParams(search).get('to')
    : `${pathname}${search}${hash}`
}

/** Off to sign in (with Kith on duality.town), and back to the page the press was on. */
export function signIn(): void {
  window.location.assign(signInHref())
}

/**
 * Asks the Worker again who is signed in. False when the
 * Worker did not say, so what this page believes is not confirmed.
 */
export async function refreshSession(): Promise<boolean> {
  const before = asked
  // A dropped network or a Worker in trouble gets two more tries, a second apart: this ask is the one
  // that sees the new session, so it must come back.
  for (let tries = 0; tries < 3; tries++) {
    if (await ask()) return true
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  // Asked for because something said the session had changed: this page goes on asking.
  // What was asked before the change says nothing about it, however late it answers.
  unsure = true
  answered = Math.max(answered, before + 1)
  if (started) {
    clearTimeout(retry)
    retry = setTimeout(askAgain, FIRST_RETRY_MS, FIRST_RETRY_MS)
  }
  return false
}

/** Signed out here: an answer still on its way is from before. */
function out(): void {
  answered = ++asked
  settled({ status: 'signedOut' })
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
  out()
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
    if (res.status === 401) out()
    throw new Error(body.errorMessage ?? `delete-account answered ${res.status}`)
  }
  out()
}
