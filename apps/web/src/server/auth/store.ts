/**
 * Accounts and sessions are the Kith Framework's (`kithtown/worker/auth`), in the
 * shared D1 database (`migrations/0001_sign_in.sql`). What is the site's own is
 * what an account saved, which goes with it.
 */
import { forgetAccount as forgetSignIn } from 'kithtown/worker/auth'
import type { Sql } from '../db'
import { OWNED } from './owned'

export { SESSION_MS, waitingFor } from 'kithtown/worker/auth'

/** Everything the account saved, named table by table (`owned.ts`), so nothing relies on the database enforcing its foreign keys. */
export async function forgetSavedRows(sql: Sql, accountId: string): Promise<void> {
  for (const { table, gone } of OWNED)
    await sql.run(`delete from ${table} where ${gone}`, accountId)
}

/** The account, every session it has and everything it saved, gone. */
export async function forgetAccount(sql: Sql, accountId: string): Promise<void> {
  await forgetSavedRows(sql, accountId)
  await forgetSignIn(sql, accountId)
}
