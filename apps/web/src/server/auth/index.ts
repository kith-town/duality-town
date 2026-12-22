/**
 * Sign-in, on the site Worker, from the Kith Framework (`kithtown/worker/auth`):
 * Discord OAuth with PKCE and nothing else, accounts and sessions in D1, the
 * session in an HttpOnly `dt_session` cookie.
 *
 *   - `GET /auth/sign-in/?to=` → Discord; `to` is a path on this site, so the
 *     player comes back to the page they left.
 *   - `GET /auth/callback/` → the account saved, a session opened, back to `to`.
 *   - `GET /auth/session/` → who is signed in (`SessionAnswer`), or 401.
 *   - `POST /auth/sign-out/` → the session closed.
 *   - `POST /auth/delete-account/` → the account and all it saved, gone, and its characters
 *     off their Kith.town seats.
 *   - `GET /auth/export-account/` → the same, as one JSON download (`./export.ts`).
 *
 * Every other route asks `identityOf` who is calling.
 */

import type { KithBinding } from 'kithtown/client'
import { forgetKithCharacters, KithRefusal } from 'kithtown/kith/worker'
import { json } from 'kithtown/worker'
import { type Auth, activityOrigin, createAuth, type Identity } from 'kithtown/worker/auth'
import { ACTIVITY_MAPPINGS } from '../../campaigns/activity/mappings'
import { AUTH_PATHS, KITH, SIGN_IN_FAILED, SIGN_IN_PAGES } from '../../lib/auth/paths'
import type { Sql } from '../db'
import { dropPortraits, type PortraitStore, portraitKeys } from '../portraits'
import { exportSavedRows } from './export'
import { forgetSavedRows } from './store'

/**
 * Sign in with Kith (see `createAuth` below). Somebody without Discord is
 * named as Kith names them (`centralNames`), so they are one and the same on
 * both, and Kith's calls find their account here by it.
 */
export const HAND_OFF = {
  self: 'duality-town',
  sites: { [KITH.name]: KITH.handOff },
  trusts: KITH.name,
  centralNames: true
} as const

export { json }

/**
 * Whether a request came from this site's own pages: its origin, or its
 * Discord Activity's frame (`<client id>.discordsays.com`), which Discord's
 * proxy forwards here (`campaigns/activity/`). Any other site's page is refused.
 */
export function sameOrigin(request: Request, url: URL = new URL(request.url)): boolean {
  const origin = request.headers.get('origin')
  return origin === url.origin || origin === activityOrigin(ACTIVITY_MAPPINGS.clientId)
}
export { discordAvatar, type Identity } from 'kithtown/worker/auth'

export type AuthDeps = {
  sql: Sql
  /** Unset, nobody can sign in with Discord. */
  discord?: { clientId: string; clientSecret: string }
  now?: () => number
  /** Run before an account is deleted, for what lives outside the database (its tables' rooms). */
  beforeForget?: (accountId: string) => Promise<void>
  /** Character artwork, deleted with the account (`../portraits.ts`). */
  portraits?: PortraitStore
  /** The account's feedback notes not yet filed, gone with it (`../feedback.ts`). */
  forgetFeedback?: (who: Identity) => Promise<void>
  /**
   * The `KITH` binding: with it, this site's own sign-in page relays email sign-in to Kith.town
   * (`handOff.relay`), and a deleted account's characters come off its Kith.town seats.
   */
  kith?: KithBinding | undefined
  /** The request's, for work that outlives the answer. */
  waitUntil?: (work: Promise<unknown>) => void
}

/** What a deletion refuses with while Kith.town can't be asked: nothing here has gone yet. */
export const KITH_AWAY =
  'Kith.town can’t be reached just now, so your characters could not come off your seats there. Nothing was deleted'

/** The names in the characters' saved bodies, as their Kith.town seats show them. */
const namesIn = (bodies: readonly { body: string }[]): string[] =>
  bodies.flatMap(({ body }) => {
    // A deleted character's row stays, its body empty.
    if (body === '') return []
    try {
      const { name } = JSON.parse(body) as { name?: unknown }
      return typeof name === 'string' ? [name] : []
    } catch {
      return []
    }
  })

/** The site's sign-in settings, the same for every route. */
function authOf(deps: AuthDeps): Auth {
  return createAuth({
    sql: deps.sql,
    discord: deps.discord,
    paths: AUTH_PATHS,
    cookiePrefix: 'dt',
    frontDoor: '/build/',
    // A sign-in that did not finish, so the page it comes back to can say so.
    failedMark: SIGN_IN_FAILED,
    // A first sign-in takes over the account made ahead under its Discord
    // username, so the characters and seats saved for that player wait for them.
    // Staging has no Discord client, so it can't ask Discord for the username.
    claimWaiting: Boolean(deps.discord),
    // Sign in with Kith: Kith is the central account, and this site signs in
    // through it, tying each account to Kith's (`migrations/0010`). A Discord
    // id this site has never seen signs in with Discord once more instead (only
    // Discord gives the username an account made ahead waits under), so that
    // account is taken over, never left behind; its next hand-off ties it.
    // Somebody without Discord is named as Kith names them (`centralNames`).
    handOff: {
      ...HAND_OFF,
      // Signed out of Kith.town, Sign in lands on this site's own page.
      ownSignIn: SIGN_IN_PAGES.signIn,
      ...(deps.kith ? { relay: deps.kith } : {})
    },
    now: deps.now,
    removeAccount: async who => {
      // The pictures its characters name, and what they are called, read before the rows go.
      const bodies = await deps.sql.all<{ body: string }>(
        'select body from characters where account_id = ?',
        who.accountId
      )
      // This site's characters come off their Kith.town seats first: only while the
      // account stands can the deletion be tried again.
      const names = namesIn(bodies)
      try {
        await forgetKithCharacters(deps.kith, who.discordId, names)
      } catch (error) {
        if (!(error instanceof KithRefusal)) throw error
        console.warn('[auth] Kith.town kept a deleted account’s characters', error)
        return json({ errorMessage: KITH_AWAY }, 503)
      }
      await deps.beforeForget?.(who.accountId)
      await deps.forgetFeedback?.(who)
      await forgetSavedRows(deps.sql, who.accountId)
      await dropPortraits(
        deps.sql,
        deps.portraits,
        who.accountId,
        bodies.flatMap(row => portraitKeys(row.body))
      )
      // Asked again: a sheet still open may have put its character back before the rows went.
      // After the answer, so Kith.town being slow never holds up the sign-in's own end.
      const again = forgetKithCharacters(deps.kith, who.discordId, names).catch(error =>
        console.warn('[auth] Kith.town was not asked again about a deleted account', error)
      )
      if (deps.waitUntil) deps.waitUntil(again)
      else await again
      return null
    },
    exportAccount: who => exportSavedRows(deps.sql, who),
    // The Discord Activity signs in with the SDK's code (`campaigns/activity/`).
    activity: true
  })
}

/** The answer for an `/auth/*` request, or `null` for a path that is not one. */
export function handleAuth(request: Request, deps: AuthDeps): Promise<Response | null> {
  return authOf(deps).handle(request)
}

/**
 * @public For every signed-in route, the builder's and Campaigns' alike.
 *
 * Who the request's session cookie signs in, or `null`. Mints nothing.
 */
export function identityOf(request: Request, sql: Sql, now = Date.now()): Promise<Identity | null> {
  return authOf({ sql, now: () => now }).identityOf(request)
}
