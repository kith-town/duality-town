/**
 * Once an hour, what each seated player plays at a table linked to Kith.town, where Kith.town
 * hasn't taken it (`table_seats.kith_told`): brought before the campaign was linked or before
 * Kith.town was told of characters at all, or said while it was away. A change is said as it is
 * made (`./kithCharacter.ts`); without this, one that missed waited for its player to open the
 * campaign's page.
 */

import { reportError } from 'kithtown/worker/errors'
import { notAway } from './kithAway'
import type { KithDeps } from './kithLink'
import { PERSON } from './kithSeats'
import { wake } from './tables'

/** How many are said in one run; those tried longest ago go first, so none waits on the others. */
const MOST = 25

/** Never throws, so it is never in the way of the job it runs beside. */
export async function tellUntold({
  sql,
  rooms,
  kith
}: KithDeps): Promise<{ told: number; left: number }> {
  let told = 0
  let left = 0
  if (kith === undefined) return { told, left }
  try {
    const seats = await sql.all<{ table_id: string; account_id: string }>(
      `select s.table_id, s.account_id from table_seats s
         join live_tables t on t.id = s.table_id join accounts a on a.account_id = s.account_id
       where t.kith_campaign_id is not null and s.kith_told is not t.kith_campaign_id
         and ${PERSON} is not null and ${notAway('t')}
       order by s.kith_tried_at, s.joined_at limit ?`,
      MOST
    )
    for (const { table_id: table, account_id: account } of seats)
      try {
        // Before its room is reached: one that can't be goes to the back too.
        await sql.run(
          'update table_seats set kith_tried_at = ? where table_id = ? and account_id = ?',
          Date.now(),
          table,
          account
        )
        await wake(sql, table, rooms)
        if (await rooms(table).tellKith(account)) told++
        else left++
      } catch (error) {
        left++
        reportError(error, { where: 'cron.kith-characters', table })
      }
  } catch (error) {
    reportError(error, { where: 'cron.kith-characters' })
  }
  return { told, left }
}
