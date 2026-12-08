/** Accounts and sessions, in the shared D1 database (`migrations/0001_sign_in.sql`). */

import type { Sql } from '../db'
import { sha256Hex } from './crypto'

/** How an account signs in, and the profile that sign-in brings. */
export type SignIn = {
  discordId: string
  name: string | null
  avatarUrl: string | null
  email: string | null
}

export type Account = SignIn & { accountId: string }

type AccountRow = {
  account_id: string
  discord_id: string
  name: string | null
  avatar_url: string | null
  email: string | null
}

function accountOf(row: AccountRow): Account {
  return {
    accountId: row.account_id,
    discordId: row.discord_id,
    name: row.name,
    avatarUrl: row.avatar_url,
    email: row.email,
  }
}

/** How long a session lasts; one used in its second half is renewed for as long again. */
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000

/**
 * An account made ahead for someone who has not signed in yet, so their
 * characters and seats wait for them: its `discord_id` is this, with their
 * Discord username, until their first sign-in takes it over.
 */
export const waitingFor = (username: string) => `pending:${username.trim().toLowerCase()}`

/**
 * The id of the account this sign-in signs in to, or `null` for its first.
 * A first sign-in takes over the account made ahead under its Discord
 * username (Discord usernames are unique), if there is one.
 */
export async function accountIdOf(
  sql: Sql,
  discordId: string,
  username?: string,
): Promise<string | null> {
  const row = await sql.first<{ account_id: string }>(
    'select account_id from accounts where discord_id = ?',
    discordId,
  )
  if (row || !username) return row?.account_id ?? null
  const ahead = await sql.first<{ account_id: string }>(
    'select account_id from accounts where discord_id = ?',
    waitingFor(username),
  )
  return ahead?.account_id ?? null
}

/** Saves the account under its id, its profile refreshed from the sign-in. */
export async function saveAccount(sql: Sql, account: Account, now: number): Promise<void> {
  await sql.run(
    `insert into accounts (account_id, discord_id, name, avatar_url, email, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict (account_id) do update set
       discord_id = excluded.discord_id, name = excluded.name,
       avatar_url = excluded.avatar_url, email = excluded.email,
       updated_at = excluded.updated_at`,
    account.accountId,
    account.discordId,
    account.name,
    account.avatarUrl,
    account.email,
    now,
    now,
  )
}

/** A new session for the account: the cookie's token. Its expired sessions go. */
export async function openSession(sql: Sql, accountId: string, now: number): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  await sql.run('delete from sessions where account_id = ? and expires_at <= ?', accountId, now)
  await sql.run(
    'insert into sessions (id, account_id, expires_at) values (?, ?, ?)',
    await sha256Hex(token),
    accountId,
    now + SESSION_MS,
  )
  return token
}

export type Session = {
  account: Account
  /** Whether this read renewed it, so the cookie is set again. */
  renewed: boolean
}

/** The live session the token names, renewed in its second half; `null` if none. */
export async function readSession(sql: Sql, token: string, now: number): Promise<Session | null> {
  const id = await sha256Hex(token)
  const row = await sql.first<AccountRow & { expires_at: number }>(
    `select accounts.*, sessions.expires_at from sessions
     join accounts on accounts.account_id = sessions.account_id
     where sessions.id = ? and sessions.expires_at > ?`,
    id,
    now,
  )
  if (row === null) return null
  const renewed = row.expires_at - now < SESSION_MS / 2
  if (renewed)
    await sql.run('update sessions set expires_at = ? where id = ?', now + SESSION_MS, id)
  return { account: accountOf(row), renewed }
}

export async function closeSession(sql: Sql, token: string): Promise<void> {
  await sql.run('delete from sessions where id = ?', await sha256Hex(token))
}

/**
 * The account, every session it has and everything it saved, gone: the player
 * deleted their account. Each table that holds an account's rows is named
 * here, so nothing relies on the database enforcing its foreign keys.
 */
export async function forgetAccount(sql: Sql, accountId: string): Promise<void> {
  await sql.run('delete from characters where account_id = ?', accountId)
  await sql.run('delete from campaigns where account_id = ?', accountId)
  await sql.run(
    'delete from table_seats where account_id = ? or table_id in (select id from live_tables where owner_id = ?)',
    accountId,
    accountId,
  )
  await sql.run('delete from live_tables where owner_id = ?', accountId)
  await sql.run('delete from sessions where account_id = ?', accountId)
  await sql.run('delete from accounts where account_id = ?', accountId)
}
