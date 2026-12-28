/**
 * Changing a campaign: joining, leaving, taking somebody off, renaming, a new invite, deleting
 * (docs/adr/006-kith-managed-tables.md). One linked to Kith.town changes there first, and
 * here only by the copy Kith answers with (`./kithTables.ts`), so while Kith can't be reached
 * nothing changes and whoever asked is told so (Jrvs, Dec 24). Any other is this site's own,
 * and Kith is never asked. Play, sheets and the stop sign need none of this.
 */

import type { CampaignCopy } from 'kithtown/client'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { type KithDeps, kithOf } from './kithTables'
import type { Person } from './table/api'

/** Somebody signed in, as the kit asks Kith for them. */
export const starterOf = (me: Pick<Identity, 'accountId' | 'discordId'>) => ({
  accountId: me.accountId,
  viewer: me.discordId
})

/** Why not, in words for whoever asked. */
export type NotChanged = { readonly status: number; readonly message: string }
export const notChanged = ({ status, message }: NotChanged): Response =>
  json({ errorMessage: message }, status)

export const CHANGE_REFUSALS = {
  behind: 'Kith.town has you in this campaign, but it isn’t here yet. Reload in a minute.',
  partWay:
    'Some of the campaigns you ran are already off your account, but Kith.town can’t be reached for the rest. Try again in a few minutes.'
} as const

/**
 * Leaving it. Kith keeps an ended campaign's roster as its record and lets nobody off, so they
 * come off here alone, noted (`cameOff`) so that no copy seats them again.
 */
export const LEAVE = (copy: CampaignCopy) =>
  copy.state === 'ended' ? null : ({ change: 'leave' } as const)

/** Deleting it. */
export const DELETE = () => ({ change: 'delete' }) as const

/**
 * Who sits at a table, the first to take it over first: longest there, whoever has signed in
 * ahead of the rest. Nobody for one whose campaign its GM deleted.
 */
export async function heirsOf(sql: Sql, tableId: string): Promise<Person[]> {
  const rows = await sql.all<{ accountId: string; name: string | null }>(
    `select s.account_id as "accountId", a.name from table_seats s
       join live_tables t on t.id = s.table_id join accounts a on a.account_id = s.account_id
     where s.table_id = ? and s.account_id <> t.owner_id
       and not exists (select 1 from campaigns c where c.account_id = t.owner_id
         and c.id = t.campaign_id and c.deleted_at is not null)
     order by coalesce(a.discord_id, '') like 'pending:%', s.joined_at, s.account_id`,
    tableId
  )
  return rows.map(r => ({ accountId: r.accountId, name: (r.name ?? '').trim() || 'Someone' }))
}

/**
 * Before an account goes: each campaign it runs that Kith keeps is handed there to whoever has
 * played it longest and can take it (Jrvs, Dec 27), or comes off this site there with nobody
 * to; or why they can't.
 */
export async function letCampaignsGo(
  deps: KithDeps,
  me: Pick<Identity, 'accountId' | 'discordId'>
): Promise<NotChanged | null> {
  const tables = await deps.sql.all<{ id: string }>(
    'select id from live_tables where owner_id = ?',
    me.accountId
  )
  const answer = await kithOf(deps).giveUp(
    starterOf(me),
    tables.map(table => table.id),
    async id => (await heirsOf(deps.sql, id)).map(heir => heir.accountId)
  )
  return answer?.partWay ? { ...answer, message: CHANGE_REFUSALS.partWay } : answer
}
