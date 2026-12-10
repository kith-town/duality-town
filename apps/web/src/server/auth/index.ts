/**
 * Sign-in, on the site Worker, as salvageunion.io does it: Discord OAuth and
 * nothing else, accounts and sessions in D1 (`./store.ts`), the session in an
 * HttpOnly cookie.
 *
 *   - `GET /auth/sign-in/?to=` → Discord, with PKCE; `to` is a path on this
 *     site, so the player comes back to the page they left.
 *   - `GET /auth/callback/` → the account saved, a session opened, back to `to`.
 *   - `GET /auth/session/` → who is signed in (`SessionAnswer`), or 401.
 *   - `POST /auth/sign-out/` → the session closed.
 *   - `POST /auth/delete-account/` → the account and all it saved, gone.
 *
 * Every other route asks `identityOf` who is calling.
 */

import { reportError } from '@srdtown/worker/errors'
import { Discord, generateCodeVerifier, generateState, OAuth2RequestError } from 'arctic'
import type { SessionAnswer } from '../../lib/auth/paths'
import { AUTH_PATHS } from '../../lib/auth/paths'
import type { Sql } from '../db'
import { dropPortraits, type PortraitStore, portraitKeys } from '../portraits'
import { base64urlJson } from './crypto'
import type { Account } from './store'
import {
  accountIdOf,
  closeSession,
  forgetAccount,
  openSession,
  readSession,
  SESSION_MS,
  saveAccount,
} from './store'

export type AuthDeps = {
  sql: Sql
  /** Unset, nobody can sign in with Discord. */
  discord?: { clientId: string; clientSecret: string }
  now?: () => number
  /** Run before an account is deleted, for what lives outside the database (its tables' rooms). */
  beforeForget?: (accountId: string) => Promise<void>
  /** Character artwork, deleted with the account (`../portraits.ts`). */
  portraits?: PortraitStore
}

const SESSION_COOKIE = 'dt_session'
const OAUTH_COOKIE = 'dt_oauth'
const OAUTH_TTL_S = 10 * 60
/** Where a sign-in with no `to` lands. */
const FRONT_DOOR = '/build/'

/** The path with its closing slash, given or not: `/auth/session` is `/auth/session/`. */
const pathOf = (url: URL) => `${url.pathname.replace(/\/$/, '')}/`

/** The answer for an `/auth/*` request, or `null` for a path that is not one. */
export async function handleAuth(request: Request, deps: AuthDeps): Promise<Response | null> {
  const url = new URL(request.url)
  const get = request.method === 'GET'
  const post = request.method === 'POST'
  switch (pathOf(url)) {
    case AUTH_PATHS.signIn:
      return get ? signIn(url, deps) : null
    case AUTH_PATHS.callback:
      return get ? callback(request, url, deps) : null
    case AUTH_PATHS.session:
      return get ? session(request, url, deps) : null
    case AUTH_PATHS.signOut:
      return post ? guarded(request, url, () => signOut(request, url, deps)) : null
    case AUTH_PATHS.deleteAccount:
      return post ? guarded(request, url, () => deleteAccount(request, url, deps)) : null
    default:
      return null
  }
}

/**
 * Whether a write comes from this site's own page. A POST, PUT or DELETE from
 * another origin is refused: the cookie alone must not act for anyone.
 */
export function sameOrigin(request: Request, url = new URL(request.url)): boolean {
  return request.headers.get('origin') === url.origin
}

function guarded(request: Request, url: URL, run: () => Promise<Response>): Promise<Response> {
  if (!sameOrigin(request, url)) return Promise.resolve(new Response('Forbidden', { status: 403 }))
  return run()
}

/** A path on this site; anything else is the front door. */
function sitePath(raw: string | null | undefined): string {
  if (!raw?.startsWith('/')) return FRONT_DOOR
  // Parsed as a browser would, which drops tabs and newlines and reads `\` as
  // `/`: whatever names another host is refused, and only the path is kept.
  const here = 'https://site.invalid'
  const parsed = new URL(raw, here)
  if (parsed.origin !== here) return FRONT_DOOR
  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}

function cookie(url: URL, name: string, value: string, maxAgeS: number, path = '/'): string {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return `${name}=${value}; Path=${path}; Max-Age=${maxAgeS}; HttpOnly; SameSite=Lax${secure}`
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return null
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' })
  for (const c of cookies) headers.append('set-cookie', c)
  return new Response(null, { status: 302, headers })
}

export function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' })
  for (const c of cookies) headers.append('set-cookie', c)
  return new Response(JSON.stringify(body), { status, headers })
}

function discordClient(url: URL, deps: AuthDeps): Discord | null {
  if (!deps.discord) return null
  return new Discord(
    deps.discord.clientId,
    deps.discord.clientSecret,
    `${url.origin}${AUTH_PATHS.callback}`,
  )
}

function signIn(url: URL, deps: AuthDeps): Response {
  const discord = discordClient(url, deps)
  if (discord === null) return new Response('Sign-in is not configured here', { status: 503 })
  const state = generateState()
  const verifier = generateCodeVerifier()
  const to = sitePath(url.searchParams.get('to'))
  const authorize = discord.createAuthorizationURL(state, verifier, ['identify', 'email'])
  return redirect(authorize.href, [
    cookie(url, OAUTH_COOKIE, base64urlJson({ state, verifier, to }), OAUTH_TTL_S, '/auth/'),
  ])
}

type OAuthCookie = { state: string; verifier: string; to: string }

function readOAuthCookie(request: Request): OAuthCookie | null {
  const raw = readCookie(request, OAUTH_COOKIE)
  if (!raw) return null
  try {
    const value = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))) as OAuthCookie
    return typeof value.state === 'string' && typeof value.verifier === 'string' ? value : null
  } catch {
    return null
  }
}

/** Discord's `/users/@me`, the fields read. */
type DiscordUser = {
  id: string
  username: string
  global_name?: string | null
  discriminator?: string
  avatar?: string | null
  email?: string | null
}

/** Discord's CDN avatar, or the default one it draws for an account without. */
export function discordAvatar(user: DiscordUser): string {
  if (user.avatar)
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}`
  const index =
    !user.discriminator || user.discriminator === '0'
      ? Number((BigInt(user.id) >> 22n) % 6n)
      : Number(user.discriminator) % 5
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`
}

async function callback(request: Request, url: URL, deps: AuthDeps): Promise<Response> {
  const saved = readOAuthCookie(request)
  const clear = cookie(url, OAUTH_COOKIE, '', 0, '/auth/')
  const to = sitePath(saved?.to)
  const code = url.searchParams.get('code')
  const discord = discordClient(url, deps)
  // Cancelled on Discord's page, or a stale or forged round trip: back where
  // the player was, signed out.
  if (!code || saved === null || saved.state !== url.searchParams.get('state') || !discord)
    return redirect(to, [clear])
  try {
    const tokens = await discord.validateAuthorizationCode(code, saved.verifier)
    const res = await fetch('https://discord.com/api/users/@me', {
      headers: { authorization: `Bearer ${tokens.accessToken()}` },
    })
    if (!res.ok) throw new Error(`Discord /users/@me answered ${res.status}`)
    const user = (await res.json()) as DiscordUser
    const now = (deps.now ?? Date.now)()
    const accountId = (await accountIdOf(deps.sql, user.id, user.username)) ?? crypto.randomUUID()
    await saveAccount(
      deps.sql,
      {
        accountId,
        discordId: user.id,
        name: user.global_name || user.username,
        avatarUrl: discordAvatar(user),
        email: user.email || null,
      },
      now,
    )
    const token = await openSession(deps.sql, accountId, now)
    return redirect(to, [clear, cookie(url, SESSION_COOKIE, token, SESSION_MS / 1000)])
  } catch (err) {
    // The player lands signed out where they were. Discord's refusal is named
    // (`invalid_client` is a wrong secret), not just its stack.
    const reason =
      err instanceof OAuth2RequestError ? `: ${err.code} ${err.description ?? ''}`.trimEnd() : ''
    reportError(err, { step: 'discord-sign-in', message: `Discord sign-in failed${reason}` })
    return redirect(to, [clear])
  }
}

/** Who a server route's caller is. */
export type Identity = {
  accountId: string
  discordId: string
  name: string | null
  avatarUrl: string | null
}

const identityFor = (a: Account): Identity => ({
  accountId: a.accountId,
  discordId: a.discordId,
  name: a.name,
  avatarUrl: a.avatarUrl,
})

/**
 * @public For every signed-in route, the builder's and Campaigns' alike.
 *
 * Who the request's session cookie signs in, or `null`. Mints nothing.
 */
export async function identityOf(
  request: Request,
  sql: Sql,
  now = Date.now(),
): Promise<Identity | null> {
  const raw = readCookie(request, SESSION_COOKIE)
  if (!raw) return null
  const found = await readSession(sql, raw, now)
  return found === null ? null : identityFor(found.account)
}

async function session(request: Request, url: URL, deps: AuthDeps): Promise<Response> {
  const raw = readCookie(request, SESSION_COOKIE)
  const signedOut = () => json(null, 401, raw ? [cookie(url, SESSION_COOKIE, '', 0)] : [])
  if (!raw) return signedOut()
  const found = await readSession(deps.sql, raw, (deps.now ?? Date.now)())
  if (found === null) return signedOut()
  const answer: SessionAnswer = {
    account: found.account.accountId,
    name: found.account.name,
    avatarUrl: found.account.avatarUrl,
  }
  return json(
    answer,
    200,
    found.renewed ? [cookie(url, SESSION_COOKIE, raw, SESSION_MS / 1000)] : [],
  )
}

function closed(url: URL): Response {
  return new Response(null, {
    status: 204,
    headers: { 'set-cookie': cookie(url, SESSION_COOKIE, '', 0), 'cache-control': 'no-store' },
  })
}

async function signOut(request: Request, url: URL, deps: AuthDeps): Promise<Response> {
  const raw = readCookie(request, SESSION_COOKIE)
  if (raw) await closeSession(deps.sql, raw)
  return closed(url)
}

/** Deletes the account, all it saved and all its sessions, so no cookie on any device outlives it. */
async function deleteAccount(request: Request, url: URL, deps: AuthDeps): Promise<Response> {
  const raw = readCookie(request, SESSION_COOKIE)
  const found = raw ? await readSession(deps.sql, raw, (deps.now ?? Date.now)()) : null
  if (found === null) return json({ errorMessage: 'Not signed in' }, 401)
  const accountId = found.account.accountId
  await deps.beforeForget?.(accountId)
  // The pictures its characters name, read before the rows go.
  const bodies = await deps.sql.all<{ body: string }>(
    'select body from characters where account_id = ?',
    accountId,
  )
  await forgetAccount(deps.sql, accountId)
  await dropPortraits(
    deps.sql,
    deps.portraits,
    accountId,
    bodies.flatMap((row) => portraitKeys(row.body)),
  )
  return closed(url)
}
