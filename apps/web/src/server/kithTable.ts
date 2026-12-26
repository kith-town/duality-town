/** Whom Kith.town can have a name for here. */

import { isDiscordId } from 'kithtown/worker/auth'
import type { Sql } from './db'

/** Whether Kith can have a name such as `PERSON` gives an account (`./kithSeats.ts`): not one made ahead of its first sign-in. */
export const nameable = (person: string | null): person is string =>
  person !== null && (isDiscordId(person) || person.startsWith('account:'))

/**
 * Whether Kith names this person so: a Discord id, or `account:<id>` of an
 * account here tied to Kith's account `<id>`. Never this site's own account ids.
 */
export async function kithKnows(sql: Sql, person: string): Promise<boolean> {
  if (isDiscordId(person)) return true
  if (!person.startsWith('account:')) return false
  const tied = await sql.first<{ tied: number }>(
    'select 1 as tied from accounts where central_id = ?',
    `kith:${person.slice('account:'.length)}`
  )
  return tied !== null
}
