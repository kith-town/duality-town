/**
 * A campaign's name is Kith.town's (docs/adr/006-kith-managed-tables.md): the
 * one players here see (`live_tables.name`) is a copy. Renamed here, Kith is
 * asked first and the copy follows once it has taken the name (`tellNames`);
 * renamed there, Kith tells this site (`renamed`, `KithSite.renamed`). A
 * campaign Kith has none for is renamed alone.
 *
 * The GM's own saved campaign has the name as they typed it at once. Until Kith
 * takes it, it waits in `name_pending` (noted by the save itself,
 * `migrations/0017_name_pending.sql`), and Kith is asked again at the GM's next
 * save and each time their campaigns are read.
 */

import type { KithBinding } from 'kithtown/client'
import type { RenamedInput } from 'kithtown/kith/worker'
import { renamedOf, siteGateway } from 'kithtown/kith/worker'
import { MAX_NAME } from '../table/protocol'
import type { Identity } from './auth/index'
import type { Sql } from './db'
import { offKith, setUpOnKith } from './kith'
import { notAway } from './kithAway'
import { kithKnows } from './kithTable'
import type { TableRooms } from './tables'

/** Longer than Kith is ever waited for: an ask older than this was cut off. */
const ASK_MS = 30_000
/** Names told one after another in one go; what is typed past that waits for the next. */
const MAX_ASKS = 5

/** Kith tells it again. */
const BUSY = 'its GM is naming it just now: tell it again'

/** A name as a live table keeps it, never half of a character that takes two. */
export const kept = (name: string): string =>
  name
    .trim()
    .slice(0, MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()

type Waiting = {
  id: string
  owner_id: string
  campaign_id: string
  kith_campaign_id: string | null
  kith_asked_id: string | null
  name: string
  name_pending: string
}

/**
 * How long a campaign's first name is left to be typed before Kith makes its side,
 * whose address there keeps the name it is made with. `waitUntil` gives 30 seconds in all.
 */
export const NAMING_MS = 10_000

/**
 * Kith is asked for each name of this GM's that waits (one campaign's, or all),
 * and the live table takes it once Kith has. `naming` waits for the rest of a first name.
 * Runs after the answer; never throws.
 */
export async function tellNames(
  kith: KithBinding | undefined,
  sql: Sql,
  me: Identity,
  campaignId?: string,
  clock: () => number = Date.now,
  naming = 0
): Promise<void> {
  try {
    const tables = await sql.all<{ id: string }>(
      `select t.id from live_tables t where t.owner_id = ? and t.name_pending is not null
         and ${notAway('t')} and (? is null or t.campaign_id = ?)`,
      me.accountId,
      campaignId ?? null,
      campaignId ?? null
    )
    for (const { id } of tables)
      for (
        let asks = 0;
        asks < MAX_ASKS && (await tellName(kith, sql, me, id, clock, naming));
        asks++
      );
  } catch (error) {
    console.warn('[kith] a campaign’s new name was not told', error)
  }
}

/** One ask, unless another is on its way (which asks again itself); whether to look again. */
async function tellName(
  kith: KithBinding | undefined,
  sql: Sql,
  me: Identity,
  id: string,
  clock: () => number,
  naming: number
): Promise<boolean> {
  const at = clock()
  const row = await sql.first<Waiting>(
    `update live_tables set name_asked_at = ?1 where id = ?2 and name_pending is not null
       and (name_asked_at is null or name_asked_at < ?1 - ${ASK_MS})
     returning id, owner_id, campaign_id, kith_campaign_id, kith_asked_id, name, name_pending`,
    at,
    id
  )
  if (row === null) return false
  // Spaces SQLite doesn't count as such: no name after all.
  if (kept(row.name_pending) === '') {
    await sql.run(
      'update live_tables set name_asked_at = null, name_pending = nullif(name_pending, ?) where id = ?',
      row.name_pending,
      id
    )
    return true
  }
  let taken = false
  try {
    taken = await kithTakes(kith, sql, me, row)
  } catch (error) {
    console.warn('[kith] a new name was not taken', id, error)
  }
  // One typed since still waits, and is asked for next.
  await sql.run(
    `update live_tables set name_asked_at = null, name = iif(?1, ?5, name),
       name_taken_at = iif(?1, ?4, name_taken_at),
       name_pending = iif(?1 and name_pending = ?2, null, name_pending)
     where id = ?3 and name_asked_at = ?4`,
    taken ? 1 : 0,
    row.name_pending,
    id,
    at,
    kept(row.name_pending)
  )
  // Nameless until now, so Kith was never asked for its side of it.
  if (taken && row.name.trim() === '' && row.kith_campaign_id === null) {
    if (naming > 0) await new Promise(resolve => setTimeout(resolve, naming))
    await setUpOnKith(sql, kith, me, row)
  }
  return taken
}

/** Whether Kith took the waiting name, or has no campaign for it to be the name of. */
async function kithTakes(
  kith: KithBinding | undefined,
  sql: Sql,
  me: Identity,
  row: Waiting
): Promise<boolean> {
  if (kith === undefined || (await offKith(sql, row)) || !(await kithKnows(sql, me.discordId)))
    return true
  const { outcome } = await siteGateway(kith, me.discordId).siteCampaignChanged({
    siteCampaignId: row.campaign_id,
    ...(row.kith_campaign_id === null ? {} : { campaignId: row.kith_campaign_id }),
    name: kept(row.name_pending)
  })
  if (outcome === 'none' && row.kith_campaign_id === null) {
    // Made or linked while Kith was answering: it has one to rename now.
    const now = await sql.first<Pick<Waiting, 'kith_campaign_id' | 'kith_asked_id'>>(
      'select kith_campaign_id, kith_asked_id from live_tables where id = ?',
      row.id
    )
    if (now && (now.kith_campaign_id !== null || now.kith_asked_id !== row.kith_asked_id))
      return kithTakes(kith, sql, me, { ...row, ...now })
  }
  return outcome === 'changed' || outcome === 'none'
}

/**
 * Kith's new name for a campaign, on every live table linked to it: the table's
 * row, the open room, then the GM's saved campaign, last, so one cut off is found
 * and told again. This site's own rename coming back finds all three there. A
 * name the GM typed that Kith has not taken yet stands, and is told next
 * (`tellNames`): only the row takes Kith's until then. While Kith is being asked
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
