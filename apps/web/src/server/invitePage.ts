/**
 * `/join/<invite>/`: the link a GM shares to invite players to a campaign. Chat apps (Discord
 * first) read its preview without running scripts, so the Worker writes the campaign's name and
 * the GM's display name into the title and description here; a browser goes straight on to the
 * campaigns app's join screen (`/campaigns/#/join/<invite>`).
 *
 * Only the name and the GM are shown, and only to someone holding the invite: nothing else of the
 * campaign leaves the GM's account. An invite that is not valid gets a plain page that says so.
 */
import { ogPath } from '../og/preview'
import type { Sql } from './db'
import { linkPage } from './linkPage'

export const JOIN_PATH = /^\/join\/([A-Za-z0-9_-]{16,64})\/?$/

export type InviteFacts = { campaign: string; gm: string } | null

export async function inviteFacts(sql: Sql, invite: string): Promise<InviteFacts> {
  const row = await sql.first<{ name: string; gm_name: string }>(
    'select name, gm_name from live_tables where invite = ?',
    invite,
  )
  if (!row) return null
  return { campaign: row.name.trim() || 'Untitled campaign', gm: row.gm_name.trim() || 'Your GM' }
}

/** The page's text: what the preview and the page say. */
export function inviteText(facts: InviteFacts): { title: string; description: string } {
  if (!facts)
    return {
      title: 'Campaign invite · Duality.town',
      description: 'This invite is not valid any more. Ask your GM for a new link.',
    }
  return {
    title: `Join ${facts.campaign} · Duality.town`,
    description: `${facts.gm} invited you to play in ${facts.campaign}. Sign in with Discord and bring a character from the Builder.`,
  }
}

/** The answer for a `/join/<invite>/` request, or null for any other path. */
export async function invitePage(request: Request, sql: Sql): Promise<Response | null> {
  const url = new URL(request.url)
  const m = JOIN_PATH.exec(url.pathname)
  if (!m || (request.method !== 'GET' && request.method !== 'HEAD')) return null
  const invite = m[1] as string
  const facts = await inviteFacts(sql, invite)
  return linkPage(request, {
    ...inviteText(facts),
    image: ogPath('invite'),
    sized: true,
    app: `/campaigns/#/join/${invite}`,
    found: facts !== null,
  })
}
