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

export const JOIN_PATH = /^\/join\/([A-Za-z0-9_-]{16,64})\/?$/

const attr = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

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
  const { title, description } = inviteText(facts)
  const app = `/campaigns/#/join/${invite}`
  const image = new URL(ogPath('invite'), url.origin).href
  const t = attr(title)
  const d = attr(description)
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="robots" content="noindex">
<meta property="og:site_name" content="Duality.town">
<meta property="og:type" content="website">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${attr(url.href)}">
<meta property="og:image" content="${attr(image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${t}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#2e2147">
<meta http-equiv="refresh" content="0; url=${attr(app)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>location.replace(${JSON.stringify(app)})</script>
</head>
<body>
<p>${d} <a href="${attr(app)}">Open the invite</a>.</p>
</body>
</html>`
  return new Response(request.method === 'HEAD' ? null : html, {
    status: facts ? 200 : 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  })
}
