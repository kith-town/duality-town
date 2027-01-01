/**
 * Starting a campaign needs Kith.town (docs/adr/006-kith-managed-tables.md):
 * campaigns are kept there, so a GM links their account first, once, and none
 * starts while Kith.town isn't answering. The Campaigns page asks before it
 * starts one, and this refuses the same, so no page can go round it.
 *
 * `/api/campaigns/start/` is the kit's (`answerCampaigns`), the same on every game site:
 *
 *   - `GET` → `{ linked, away, tables }`: whether this account is linked, whether Kith.town
 *     answers, and the campaigns they run there that no game site has.
 *   - `POST` `{ link: true }` → links them; answered as the GET.
 *   - `POST` `{ id?, kithCampaignId? }` → makes the campaign, with its live table, on the
 *     Kith.town campaign they picked or a new one, and answers `{ campaign }`. Asked again after
 *     an answer that got lost, it answers the one it made.
 *
 * A campaign saved here for the first time by a device (`PUT`, an imported one)
 * must pass the same (`mayKeepNew`), unless it was made before linking was asked for.
 */

import { answerCampaigns } from 'kithtown/kith/worker'
import type { Campaign } from '../campaigns/campaign'
import type { Identity } from './auth/index'
import { type KithDeps, kithOf } from './kithTables'
import { refusedWith } from './refused'

/** The answer for `/api/campaigns/start/`, from a signed-in GM on this site's own page. */
export const handleStart = (
  request: Request,
  path: string,
  deps: KithDeps,
  me: Identity
): Promise<Response | null> =>
  answerCampaigns(request, {
    campaigns: kithOf(deps),
    path,
    me,
    async show(id) {
      const saved = await deps.sql.first<{ body: string }>(
        `select c.body from campaigns c join live_tables t on t.owner_id = c.account_id
           and t.campaign_id = c.id where t.id = ? and c.deleted_at is null`,
        id
      )
      return saved && { campaign: JSON.parse(saved.body) as Campaign }
    }
  })

/**
 * Why a campaign a device saves here for the first time can't be, or null: it was
 * made (`createdAt`) before linking was asked for, or they may start one.
 */
export async function mayKeepNew(
  deps: KithDeps,
  me: Identity,
  createdAt: unknown
): Promise<Response | null> {
  if (deps.kith === undefined) return null
  const rule = await deps.sql.first<{ since: number }>('select since from kith_required')
  if (rule === null || (typeof createdAt === 'number' && createdAt < rule.since)) return null
  return refusedWith(() => kithOf(deps).mayStart(me))
}
