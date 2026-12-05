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
} as const

/** What `session` answers when signed in. */
export type SessionAnswer = {
  /** The account's id (`accounts.account_id`). */
  account: string
  /** Discord's display name and avatar, for the header. */
  name: string | null
  avatarUrl: string | null
}
