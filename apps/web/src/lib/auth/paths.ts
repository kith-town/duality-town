import { KITH_SITE } from 'kithtown/kith/core'
import { SITE_ORIGIN } from '../site'

/**
 * The sign-in's addresses on the site, served by the Worker (`src/server/auth/`).
 * Each ends in a slash, as every address on this site does (`trailingSlash`):
 * without it the Worker answers a redirect, which a POST does not survive.
 */
export const AUTH_PATHS = {
  /** `GET ?to=<site path>`: off to Discord, back to `to`. */
  signIn: '/auth/sign-in/',
  /** `GET`: Discord's redirect back. */
  callback: '/auth/callback/',
  /** `GET`: who is signed in (`SessionAnswer`), or a 401. */
  session: '/auth/session/',
  /** `POST`: ends the session. */
  signOut: '/auth/sign-out/',
  /** `POST`: deletes everything the account holds, then its sign-in and every session. */
  deleteAccount: '/auth/delete-account/',
  /** `GET`: everything the account holds, as one JSON download. A plain link starts it. */
  exportAccount: '/auth/export-account/',
  /**
   * Sign in with Kith (`kithtown/worker/auth` `handOff`): `GET ?from=kith&to=<site path>`
   * (with `sign-in=1` for the button) asks Kith who is signed in there and
   * lands on `to` signed in. This site only takes; Kith alone gives.
   */
  handOff: '/auth/hand-off/',
  /**
   * This site's own sign-in page's email routes (`/sign-in/`), relayed to
   * Kith.town's accounts over the `KITH` binding (`kithtown/worker/auth`
   * `handOff.relay`): `sign-in/`, `sign-up/`, `forgot/` and `reset/` under it.
   */
  relay: '/auth/relay/'
} as const

/** This site's own sign-in pages, in its look (`pages/sign-in.astro`). */
export const SIGN_IN_PAGES = {
  signIn: '/sign-in/',
  signUp: '/sign-up/',
  reset: '/reset-password/'
} as const

/**
 * The mark a sign-in that did not finish leaves for the page it comes back to:
 * a cookie the Worker sets (`failedMark`) and the page says once and takes away
 * (`signInFailed.ts`). It says only that it failed, never why.
 */
export const SIGN_IN_FAILED = 'dt_sign_in=failed'

/** As `SIGN_IN_FAILED`, for one not started since Kith.town isn't answering (`awayMark`). */
export const SIGN_IN_AWAY = 'dt_sign_in=away'

/** Kith, where this site's accounts sign in (`handOff`), its hand-off address, and what it calls this site. */
export const KITH = {
  name: 'kith',
  self: 'duality-town',
  handOff: `${KITH_SITE}/auth/hand-off/`,
  /** Answers well while Kith.town works: asked before a visitor is sent there to sign in. */
  health: '/healthz'
} as const

/** The one host Kith hands visitors back to: a local build signs in with Discord. */
export const SITE_HOST: string = new URL(SITE_ORIGIN).host

/**
 * Where Sign in goes, to come back to `to`: Sign in with Kith on duality.town;
 * Discord's own round trip on a local build.
 */
export function signInFor(to: string, hostname: string): string {
  const back = encodeURIComponent(to)
  return hostname === SITE_HOST
    ? `${AUTH_PATHS.handOff}?from=${KITH.name}&sign-in=1&to=${back}`
    : `${AUTH_PATHS.signIn}?to=${back}`
}

/**
 * The account a list's request is for, as the page knows it. A tab left open
 * while someone else signed in asks with its old one: the Worker answers 409
 * (`isForAnother`), so no player's work lands in another's account.
 */
export const FOR_ACCOUNT = 'x-duality-account'

export const isForAnother = (request: Request, accountId: string): boolean => {
  const meant = request.headers.get(FOR_ACCOUNT)
  return meant !== null && meant !== accountId
}

/** What `session` answers when signed in. */
export type SessionAnswer = {
  /** The account's id (`accounts.account_id`). */
  account: string
  /** Discord's display name and avatar, for the header. */
  name: string | null
  avatarUrl: string | null
}
