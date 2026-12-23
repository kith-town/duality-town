/**
 * Once a night, how many campaigns made here in the last week should have their
 * side on Kith.town and don't: a page without its Kith.town section, which nobody
 * reports. An error puts the count in Workers Issues. A seat Kith.town refuses is
 * its answer (left, removed, full, ended), and the player's own page says it.
 */
import { reportError } from 'kithtown/worker/errors'
import type { Sql } from './db'

const HOUR_MS = 60 * 60 * 1000
const WEEK_MS = 7 * 24 * HOUR_MS

/**
 * Only the campaigns of a GM who links them (`kith_linked`), named, not deleted and
 * not made in the last hour. One Kith.town has made its side of (`kith_asked_id`) is
 * its own to link, and one its GM took off is meant (`kith_off`).
 */
export async function missingOnKith(sql: Sql, now: number): Promise<number> {
  const row = await sql.first<{ missing: number }>(
    `select count(*) as missing from live_tables t
       join kith_linked k on k.account_id = t.owner_id
     where t.kith_campaign_id is null and t.kith_asked_id is null
       and trim(coalesce(t.name_pending, t.name)) != ''
       and t.created_at between ? and ?
       and not exists (select 1 from kith_off o
         where o.account_id = t.owner_id and o.campaign_id = t.campaign_id)
       and not exists (select 1 from campaigns c
         where c.account_id = t.owner_id and c.id = t.campaign_id and c.deleted_at is not null)`,
    now - WEEK_MS,
    now - HOUR_MS
  )
  return row?.missing ?? 0
}

/** Counted and said, never in the way of the job it runs beside. */
export async function sayMissing(sql: Sql, now: number): Promise<void> {
  try {
    const missing = await missingOnKith(sql, now)
    if (missing > 0)
      reportError(new Error('Campaigns are missing on Kith.town'), { where: 'cron.kith', missing })
  } catch (error) {
    reportError(error, { where: 'cron.kith' })
  }
}
