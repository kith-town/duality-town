/**
 * A campaign's name is Kith.town's (docs/adr/006-kith-managed-tables.md): the
 * one here is a copy, kept by `./kithCopy.ts` once this site has one. Until
 * then Kith tells this site of a rename (`renamed`, `KithSite.renamed`).
 */

import type { RenamedInput } from 'kithtown/kith/worker'
import { renamedOf } from 'kithtown/kith/worker'
import { MAX_NAME } from '../table/protocol'
import type { Sql } from './db'
import type { TableRooms } from './tables'

/** Longer than Kith is ever waited for: an ask older than this was cut off. */
const ASK_MS = 30_000

/** Kith tells it again. */
const BUSY = 'its GM is naming it just now: tell it again'

/** A name as a live table keeps it, never half of a character that takes two. */
export const kept = (name: string): string =>
  name
    .trim()
    .slice(0, MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()

/**
 * Kith's new name for a campaign, on every live table linked to it: the table's
 * row, the open room, then the GM's saved campaign, last, so one cut off is found
 * and told again. This site's own rename coming back finds all three there. A
 * name the GM typed that Kith has not taken yet stands: only the row takes Kith's until then. While Kith is being asked
 * for one, which of the two came last isn't known: it is told again after.
 */
export async function renamed(
  sql: Sql,
  rooms: TableRooms,
  raw: RenamedInput,
  now: number = Date.now()
): Promise<{ ok: true }> {
  const input = renamedOf(raw)
  const name = kept(input?.name ?? '')
  if (input === null || name === '') throw new Error('not a campaign’s name')
  const tables = await sql.all<{
    id: string
    pending: string | null
    asked_at: number | null
    taken_at: number | null
    body: string | null
    typed: string | null
  }>(
    `select t.id, t.name_pending as pending, t.name_asked_at as asked_at,
       t.name_taken_at as taken_at, c.body,
       trim(json_extract(c.body, '$.name')) as typed
     from live_tables t left join campaigns c on c.account_id = t.owner_id
       and c.id = t.campaign_id and c.deleted_at is null
     where t.kith_campaign_id = ?1 and (t.name != ?2 or (t.name_pending is null
       and c.body is not null and trim(json_extract(c.body, '$.name')) is not ?2))`,
    input.kithCampaignId,
    name
  )
  for (const t of tables) {
    // Nor just after: one Kith took before that may still be on its way here.
    if (Math.max(t.asked_at ?? -Infinity, t.taken_at ?? -Infinity) > now - ASK_MS)
      throw new Error(BUSY)
    const stands = t.pending !== null && t.pending !== name
    // With no saved copy to find it by again, the room goes first.
    if (!stands && t.body === null) await rooms(t.id).rename(name)
    const row = await sql.first(
      `update live_tables set name = ?1, name_pending = nullif(name_pending, ?1)
       where id = ?2 and name_pending is ?3 returning id`,
      name,
      t.id,
      t.pending
    )
    if (row === null) throw new Error(BUSY)
    if (stands) continue
    await rooms(t.id).rename(name)
    // The GM's own coming back, its answer lost, is saved already: they may be typing on.
    if (t.body === null || t.typed === name) continue
    // Newer than the copy it changes, as a device's own save is, so every device takes it.
    // Only over the copy read here: a save landing meanwhile may have named it.
    const saved = await sql.first(
      `update campaigns set updated_at = max(updated_at + 1, ?1),
         body = json_set(body, '$.name', ?2, '$.updatedAt', max(updated_at + 1, ?1))
       where body = ?3 and deleted_at is null and (account_id, id) =
         (select owner_id, campaign_id from live_tables where id = ?4)
       returning id`,
      now,
      name,
      t.body,
      t.id
    )
    if (saved === null) throw new Error(BUSY)
  }
  return { ok: true }
}
