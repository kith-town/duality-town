/** Campaigns that end here: deleted by their GM, or given up with their account. */

import type { Identity } from './auth/index'
import { type KithDeps, kithOf } from './kithTables'
import { refusedWith } from './refused'

/**
 * A deleted campaign closes its table, so nobody is left at one with no GM: once Kith.town
 * has let go of one it keeps, or why it can't be deleted now.
 */
export async function closeCampaignTable(
  deps: KithDeps,
  me: Identity,
  campaignId: string
): Promise<Response | null> {
  const row = await deps.sql.first<{ id: string }>(
    'select id from live_tables where owner_id = ? and campaign_id = ?',
    me.accountId,
    campaignId
  )
  if (row === null) return null
  return refusedWith(() => kithOf(deps, { deleted: true }).end(me, row.id))
}

/**
 * Before an account goes: each campaign it runs goes to whoever has sat there longest
 * (Jrvs, Dec 27), or closes with nobody at it, and it leaves the rest; on Kith.town first, where
 * it keeps them. Or the answer that says why not yet.
 */
export async function giveUpTables(deps: KithDeps, me: Identity): Promise<Response | null> {
  const theirs = await deps.sql.all<{ id: string; gone: number }>(
    `select t.id, t.owner_id = ?1 and exists (select 1 from campaigns c where c.account_id = ?1
       and c.id = t.campaign_id and c.deleted_at is not null) as gone
     from live_tables t where t.owner_id = ?1 or exists (select 1 from table_seats s
       where s.table_id = t.id and s.account_id = ?1)`,
    me.accountId
  )
  // What it rolled goes first: once it has left a campaign, a second try would not find it there.
  await Promise.all(
    theirs.filter(({ gone }) => !gone).map(({ id }) => deps.rooms(id).forgetRolls(me.accountId))
  )
  return refusedWith(
    async () => {
      // Its campaign was deleted before, though its table stayed: nobody's to take over.
      for (const { id, gone } of theirs) if (gone) await kithOf(deps, { deleted: true }).end(me, id)
      await kithOf(deps).closeAccount(
        me,
        theirs.filter(({ gone }) => !gone).map(({ id }) => id)
      )
    },
    ({ code, message }) =>
      code === 'partWay' ? message : `Your account was not deleted. ${message}`
  )
}

/**
 * Before an account goes: its characters, by these names, come off its Kith.town seats, which
 * only it can ask. Or the answer that says why not yet: nothing here has gone.
 */
export const forgetPlayed = (
  deps: KithDeps,
  me: Identity,
  names: readonly string[]
): Promise<Response | null> =>
  refusedWith(
    () => kithOf(deps).forgetCharacters(me, names),
    ({ message }) => `Your account was not deleted. ${message}`
  )
