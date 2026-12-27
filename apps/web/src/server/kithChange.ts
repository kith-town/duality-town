/**
 * Changing a campaign: joining, leaving, taking somebody off, renaming, a new invite, deleting
 * (docs/adr/006-kith-managed-tables.md). One linked to Kith.town changes there first, and
 * here only by the copy Kith answers with (`./kithCopy.ts`), so while Kith can't be reached
 * nothing changes and whoever asked is told so (Jrvs, Dec 24). Any other is this site's own,
 * and Kith is never asked. Play, sheets and the stop sign need none of this.
 */

import type { CampaignChange, CampaignCopy } from 'kithtown/client'
import { changeOnKith, goneOnKith, type NotChangedOnKith, personOnCopy } from 'kithtown/kith/worker'
import { type Identity, json, KITH_PEOPLE } from './auth/index'
import type { Sql } from './db'
import { unlink } from './kithCopy'
import { type KithDeps, keptTables } from './kithLink'
import type { Person } from './table/api'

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
 * come off here alone, noted (`noteOff`) so that no copy seats them again.
 */
export const LEAVE = (copy: CampaignCopy) =>
  copy.state === 'ended' ? null : ({ change: 'leave' } as const)

/** Deleting it. */
export const DELETE = () => ({ change: 'delete' }) as const

/**
 * Ask Kith for a change to table `id`'s campaign, as `me`, and take the copy it answers.
 * `alone`: Kith does not keep this one, or doesn't know them, so the caller makes the change here.
 * `change` names it from the copy held, or null for somebody no copy can have. `gms`: only its GM
 * may make it.
 */
export async function askKith(
  deps: KithDeps,
  me: Pick<Identity, 'discordId'>,
  id: string,
  change: (copy: CampaignCopy) => CampaignChange | null | Promise<CampaignChange | null>,
  gms = false
): Promise<'done' | 'alone' | NotChangedOnKith> {
  // Made there, and never linked as its GM has not signed in there: nothing here waits on it.
  const made =
    change === DELETE &&
    (await deps.sql.first<{ asked: string }>(
      `select kith_asked_id as asked from live_tables
       where id = ? and kith_campaign_id is null and kith_asked_id <> ?`,
      id,
      ''
    ))
  if (made) await goneOnKith(deps.kith, me.discordId, made.asked)
  return changeOnKith(deps.kith, keptTables(deps), { id, viewer: me.discordId, gms }, change)
}

/** Kith's `person` for account `accountId` here, or for a player with none yet, by that `person`. */
export const personOn = (sql: Sql, copy: CampaignCopy, accountId: string) =>
  personOnCopy(sql, copy, accountId, KITH_PEOPLE)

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
 * to; or why they can't. Each is done with alone, so a try cut short leaves nothing half linked.
 */
export async function letCampaignsGo(
  deps: KithDeps,
  me: Pick<Identity, 'accountId' | 'discordId'>
): Promise<NotChanged | null> {
  const { sql, rooms } = deps
  const tables = await sql.all<{ id: string }>(
    'select id from live_tables where owner_id = ? and (kith_campaign_id is not null or kith_asked_id <> ?)',
    me.accountId,
    ''
  )
  let some = false
  for (const { id } of tables) {
    const answer = (await handedOn(deps, me, id)) ?? (await askKith(deps, me, id, DELETE))
    if (answer === 'handed') some = true
    else if (answer === 'done') {
      some = true
      // Still played here, its new GM opening it links it anew.
      await unlink(sql, rooms, id, { again: true })
    }
    // Kith's no is that they don't run it there, or have no account: nothing of theirs to let go.
    else if (answer !== 'alone' && answer.why !== 'refused')
      return some ? { ...answer, message: CHANGE_REFUSALS.partWay } : answer
  }
  return null
}

/** `handed` once a player has the campaign on Kith, null with nobody who can, or why Kith can't say. */
async function handedOn(
  deps: KithDeps,
  me: Pick<Identity, 'discordId'>,
  id: string
): Promise<'handed' | null | NotChangedOnKith> {
  for (const { accountId } of await heirsOf(deps.sql, id)) {
    const answer = await askKith(deps, me, id, async copy => {
      const person = await personOn(deps.sql, copy, accountId)
      return person === null ? null : { change: 'hand-over', person }
    })
    if (answer === 'done') return 'handed'
    // Linked there no more, it is this site's own now, to hand on here (`forgetTables`).
    if (answer !== 'alone' && answer.why === 'gone') return null
    if (answer !== 'alone' && answer.why !== 'refused') return answer
  }
  return null
}
