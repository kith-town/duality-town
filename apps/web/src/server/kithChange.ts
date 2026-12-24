/**
 * Changing a campaign: joining, leaving, taking somebody off, renaming, a new invite, deleting
 * (docs/adr/006-kith-managed-tables.md). One linked to Kith.town changes there first, and
 * here only by the copy Kith answers with (`./kithCopy.ts`), so while Kith can't be reached
 * nothing changes and whoever asked is told so (Jrvs, Dec 24). Any other is this site's own,
 * and Kith is never asked. Play, sheets and the stop sign need none of this.
 */

import type { CampaignChange, CampaignCopy } from 'kithtown/client'
import { askKithChange, kithNames } from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { heldCopy, takeCopy, unlink } from './kithCopy'
import { type KithDeps, linkUp, tellGone } from './kithLink'
import { accountsHere } from './kithSite'
import { kithKnows } from './kithTable'

/** Why not, in words for whoever asked. */
export type NotChanged = { readonly status: number; readonly message: string }
export const notChanged = ({ status, message }: NotChanged): Response =>
  json({ errorMessage: message }, status)

export const CHANGE_REFUSALS = {
  away: 'Kith.town can’t be reached, so nothing was changed. Try again in a few minutes.',
  waitlisted:
    'The campaign is full, so you’re on its waiting list on Kith.town. It shows here once you have a seat.',
  behind: 'Kith.town has you in this campaign, but it isn’t here yet. Reload in a minute.'
} as const

const STATUS = { away: 503, unsure: 504, refused: 409, gone: 409 } as const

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
 * `alone`: Kith does not keep this one, or doesn't know them, so the caller makes the change here. `change` names
 * it from the copy held, or null for somebody no copy can have.
 */
export async function askKith(
  deps: KithDeps,
  me: Pick<Identity, 'discordId'>,
  id: string,
  change: (copy: CampaignCopy) => CampaignChange | null | Promise<CampaignChange | null>
): Promise<'done' | 'alone' | NotChanged> {
  const { sql, rooms, kith } = deps
  const row = await sql.first<{ linked: string | null; asked: string | null }>(
    'select kith_campaign_id as linked, kith_asked_id as asked from live_tables where id = ?',
    id
  )
  // Made there, and never linked as its GM has not signed in there: nothing here waits on it.
  if (row && !row.linked && row.asked && change === DELETE) {
    await tellGone(kith, me.discordId, row.asked)
    return 'alone'
  }
  if (!row?.linked || !(await kithKnows(sql, me.discordId))) return 'alone'
  // Linked before this site kept copies: it gets its first now, or with Kith's hourly run.
  if ((await heldCopy(sql, id)) === null) {
    const linked = await linkUp(deps, id, { retry: null })
    if (linked === 'away') return { status: STATUS.away, message: CHANGE_REFUSALS.away }
    if (linked === 'alone') return 'alone'
  }
  const held = await heldCopy(sql, id)
  const asked = held && (await change(held.copy))
  if (!held || !asked) return 'alone'
  const answer = await askKithChange(kith, me.discordId, held.link, asked)
  if (!answer.ok) {
    if (answer.why === 'gone') {
      await unlink(sql, rooms, id)
      if (asked.change === 'delete') return 'alone'
    }
    return { status: STATUS[answer.why], message: answer.message }
  }
  if (answer.copy !== null)
    // Kith has made the change: kept here now, or when Kith sends it again.
    await takeCopy(sql, rooms, answer.copy).catch(error =>
      reportError(error, { where: 'kith.change', table: id, change: asked.change })
    )
  if (answer.outcome === 'waitlisted') return { status: 409, message: CHANGE_REFUSALS.waitlisted }
  return 'done'
}

/** Kith's `person` for account `accountId` here, or for a player with none yet, by that `person`. */
export async function personOn(
  sql: Sql,
  copy: CampaignCopy,
  accountId: string
): Promise<string | null> {
  for (const player of copy.players) {
    if (player.person === accountId) return player.person
    const theirs = await accountsHere(sql, kithNames(player), Date.now(), player.username)
    if (theirs.includes(accountId)) return player.person
  }
  return null
}

/**
 * Before an account goes: the campaigns it runs that Kith keeps come off this site there, as
 * each deleted alone would, or why they can't. Each is this site's own once Kith has let it go,
 * so a try cut short leaves nothing half linked.
 */
export async function letCampaignsGo(
  deps: KithDeps,
  me: Pick<Identity, 'accountId' | 'discordId'>
): Promise<NotChanged | null> {
  const tables = await deps.sql.all<{ id: string }>(
    'select id from live_tables where owner_id = ? and (kith_campaign_id is not null or kith_asked_id <> ?)',
    me.accountId,
    ''
  )
  for (const { id } of tables) {
    const answer = await askKith(deps, me, id, DELETE)
    // Kept after all, as a later one can't be let go now: its GM opening it links it anew.
    if (answer === 'done') await unlink(deps.sql, deps.rooms, id, { again: true })
    // Kith's no is that they don't run it there, or have no account: nothing of theirs to let go.
    else if (answer !== 'alone' && answer.status !== STATUS.refused) return answer
  }
  return null
}
