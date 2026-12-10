/**
 * `/t/<table>/`: the link to a campaign's live table (docs/adr/004-live-table.md), for the GM and
 * the players to paste where they talk. A chat app previews it from this page: the campaign's
 * name, its GM and how many players sit at it, with the campaign image drawn at build
 * (`/og/campaign.png`). A browser goes on into the campaigns app: the GM to their campaign, anyone
 * else to the player's view, which asks them to sign in and lets in only those seated.
 *
 * The table's id is a 32-character random string only its GM and players are given, and the page
 * says no more than the invite link does: the name and the GM, plus the count of players.
 */
import { ogPath } from '../og/preview'
import type { Sql } from './db'
import { linkPage } from './linkPage'

export const TABLE_LINK = /^\/t\/([a-f0-9]{32})\/?$/

export type TableFacts = { campaign: string; gm: string; players: number } | null

export async function tableFacts(
  sql: Sql,
  id: string,
): Promise<(TableFacts & { owner: string; campaignId: string }) | null> {
  const row = await sql.first<{
    name: string
    gm_name: string
    owner_id: string
    campaign_id: string
    players: number
  }>(
    `select t.name, t.gm_name, t.owner_id, t.campaign_id,
       (select count(*) from table_seats s where s.table_id = t.id) as players
     from live_tables t where t.id = ?`,
    id,
  )
  if (!row) return null
  return {
    campaign: row.name.trim() || 'Untitled campaign',
    gm: row.gm_name.trim() || 'their GM',
    players: row.players,
    owner: row.owner_id,
    campaignId: row.campaign_id,
  }
}

/** The link's preview text. */
export function tableText(facts: TableFacts): { title: string; description: string } {
  if (!facts)
    return {
      title: 'Campaign · Duality.town',
      description: 'This campaign is not running on Duality.town any more.',
    }
  const party =
    facts.players === 0
      ? 'No players have joined yet.'
      : `${facts.players} ${facts.players === 1 ? 'player' : 'players'} at the table.`
  return {
    title: `${facts.campaign} · Duality.town`,
    description: `A Daggerheart™ campaign run by ${facts.gm}. ${party} Open it to see the party, Fear and countdowns.`,
  }
}

/**
 * The answer for a `/t/<table>/` request, or null for any other path. `accountOf` names who is
 * asking, so the GM lands on their own campaign.
 */
export async function tablePage(
  request: Request,
  sql: Sql,
  accountOf: (request: Request) => Promise<string | null>,
): Promise<Response | null> {
  const m = TABLE_LINK.exec(new URL(request.url).pathname)
  if (!m || (request.method !== 'GET' && request.method !== 'HEAD')) return null
  const id = m[1] as string
  const facts = await tableFacts(sql, id)
  const gm = facts !== null && (await accountOf(request)) === facts.owner
  return linkPage(request, {
    ...tableText(facts),
    image: ogPath('campaign'),
    sized: true,
    app: gm ? `/campaigns/#/g/${facts.campaignId}` : `/campaigns/#/t/${id}`,
    found: facts !== null,
  })
}
