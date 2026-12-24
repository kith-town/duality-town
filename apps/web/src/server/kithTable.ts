/**
 * The live table here that answers for a Kith table: `KithSite.seat` seats on
 * it, `KithSite.seated` reads it, and an invite here seats on Kith only from it.
 */

import { isDiscordId } from 'kithtown/worker/auth'
import type { Sql } from './db'

export type KithLinkedTable = {
  id: string
  owner_id: string
  campaign_id: string
  gm: string | null
}

/**
 * The live table linked to a Kith table, its campaign not deleted here, run by
 * `gm` (Discord id) or, without one, by the GM whose linked table was made last
 * (a Kith table passed to a new GM, provisioned again). Of one GM's tables
 * linked to it, the one made first, the one `provision` answers Kith.
 */
export async function tableFor(
  sql: Sql,
  kithCampaignId: string,
  gm?: string
): Promise<KithLinkedTable | null> {
  const rows = await sql.all<KithLinkedTable>(
    // The GM as the rooms and Kith name them: their Discord id, or without one their Kith account.
    `select t.id, t.owner_id, t.campaign_id,
       coalesce(a.discord_id, case when a.central_id like 'kith:%'
         then 'account:' || substr(a.central_id, 6) end) as gm
     from live_tables t
     left join accounts a on a.account_id = t.owner_id
     where t.kith_campaign_id = ? and not exists (
       select 1 from campaigns c where c.account_id = t.owner_id and c.id = t.campaign_id
         and c.deleted_at is not null)
     order by t.created_at desc, t.id desc`,
    kithCampaignId
  )
  const owner = gm ?? rows.find(r => r.gm !== null)?.gm
  // Of the GM's own tables linked to it, the one made first, as `provision` answers Kith.
  return [...rows].reverse().find(r => r.gm !== null && r.gm === owner) ?? null
}

/**
 * Kith's answer to a seat at `kithCampaignId`, kept (`kith_seat_asks`): seated, or
 * its words for refusing. Seated, an invite followed here is seen to.
 */
export async function keepSeatAnswer(
  sql: Sql,
  tableId: string,
  accountId: string,
  kithCampaignId: string,
  { asked, refusal = null }: { asked: number; refusal?: string | null }
): Promise<void> {
  await sql.run(
    `insert into kith_seat_asks (table_id, account_id, kith_campaign_id, answered_at, refusal)
     values (?, ?, ?, ?, ?)
     on conflict (table_id, account_id, kith_campaign_id) do update
       set answered_at = excluded.answered_at, refusal = excluded.refusal`,
    tableId,
    accountId,
    kithCampaignId,
    asked,
    refusal
  )
  if (refusal === null) await inviteSeenTo(sql, tableId, accountId, asked)
}

/** They are on the Kith table, as asked at `asked`: an invite followed here by then has done its work. */
function inviteSeenTo(sql: Sql, tableId: string, accountId: string, asked: number): Promise<void> {
  return sql.run(
    `update table_seats set invited_at = null
     where table_id = ? and account_id = ? and invited_at <= ?`,
    tableId,
    accountId,
    asked
  )
}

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
