/**
 * Accounts and sessions are the Kith Framework's (`kithtown/worker/auth`), in the
 * shared D1 database (`migrations/0001_sign_in.sql`). What is the site's own is
 * what an account saved, which goes with it.
 */
import { forgetAccount as forgetSignIn } from 'kithtown/worker/auth'
import type { Sql } from '../db'

export { SESSION_MS, waitingFor } from 'kithtown/worker/auth'

/**
 * Everything the account saved: its characters and their share links, its
 * campaigns, their kept versions, tables, seats and Discord channels.
 * Each table that holds an account's rows is named here, so nothing relies on
 * the database enforcing its foreign keys.
 */
export async function forgetSavedRows(sql: Sql, accountId: string): Promise<void> {
  await sql.run('delete from character_shares where account_id = ?', accountId)
  await sql.run('delete from characters where account_id = ?', accountId)
  await sql.run('delete from saved_versions where account_id = ?', accountId)
  await sql.run('delete from discord_channels where account_id = ?', accountId)
  await sql.run('delete from channels_let_go where account_id = ?', accountId)
  await sql.run('delete from campaigns where account_id = ?', accountId)
  await sql.run(
    'delete from table_seats where account_id = ? or table_id in (select id from live_tables where owner_id = ?)',
    accountId,
    accountId
  )
  await sql.run(
    'delete from seat_removals where account_id = ? or table_id in (select id from live_tables where owner_id = ?)',
    accountId,
    accountId
  )
  await sql.run(
    'delete from kith_seat_asks where account_id = ? or table_id in (select id from live_tables where owner_id = ?)',
    accountId,
    accountId
  )
  await sql.run(
    'delete from kith_copies where table_id in (select id from live_tables where owner_id = ?)',
    accountId
  )
  await sql.run('delete from seat_leaves where account_id = ?', accountId)
  await sql.run('delete from kith_characters where account_id = ?', accountId)
  await sql.run('delete from kith_off where account_id = ?', accountId)
  await sql.run('delete from kith_linked where account_id = ?', accountId)
  await sql.run('delete from kith_picks where account_id = ?', accountId)
  // No longer written: a GM can't hide the Kith.town tab. What was kept goes with the account.
  await sql.run('delete from kith_hidden where account_id = ?', accountId)
  await sql.run('delete from live_tables where owner_id = ?', accountId)
}

/** The account, every session it has and everything it saved, gone. */
export async function forgetAccount(sql: Sql, accountId: string): Promise<void> {
  await forgetSavedRows(sql, accountId)
  await forgetSignIn(sql, accountId)
}
