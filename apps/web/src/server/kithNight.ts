/**
 * Once a night, each copy of a Kith.town campaign here against the campaign itself
 * (docs/adr/006-kith-managed-tables.md). Kith sends every change and asks until it is
 * answered, so there should be nothing to find: what differs is put right and said, as an
 * error in Workers Issues.
 */

import { newestCopy } from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import { heldCopy, settle, takeCopy, unlink } from './kithCopy'
import type { KithDeps } from './kithLink'

const WHERE = 'cron.kith'

/** Never throws, so it is never in the way of the job it runs beside. How many differed. */
export async function checkCopies({ sql, rooms, kith }: KithDeps): Promise<number> {
  if (kith === undefined) return 0
  let differ = 0
  const say = (message: string, table: string, more: Record<string, unknown> = {}) => {
    differ++
    reportError(new Error(message), { where: WHERE, table, ...more })
  }
  try {
    const tables = await sql.all<{ id: string }>(
      // In no order, so a night that can't reach them all misses others the next.
      'select id from live_tables where kith_campaign_id is not null order by random()'
    )
    for (const { id } of tables)
      try {
        const held = await heldCopy(sql, id)
        if (held === null) {
          say('A campaign on Kith.town has no copy here', id)
          continue
        }
        const newest = await newestCopy(kith, held.link, held.number)
        // Kith can't say: tomorrow, then.
        if (newest === null) continue
        // Changed here while Kith was asked, by a copy that came the usual way.
        const now = await heldCopy(sql, id)
        if (now?.number !== held.number) continue
        if (newest === 'gone') {
          await unlink(sql, rooms, id)
          say('A campaign here is linked no more, and Kith.town had not said', id)
          continue
        }
        // What the copy here already said, and the rows did not.
        const settled = await settle(sql, rooms, id)
        if (settled && settled.changed.length > 0)
          say('A campaign here was not as its copy', id, { differs: settled.changed.join(', ') })
        if (newest.number > held.number) {
          await takeCopy(sql, rooms, newest)
          say('A copy from Kith.town was missed', id, { held: held.number, now: newest.number })
        }
      } catch (error) {
        reportError(error, { where: WHERE, table: id })
      }
  } catch (error) {
    reportError(error, { where: WHERE })
  }
  return differ
}
