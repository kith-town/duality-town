/**
 * A live table run on Kith (docs/adr/006-kith-managed-tables.md): the Kith
 * campaign the GM linked it to, read through Kith's gateway (`KITH`, a service
 * binding) as whoever is looking, and a seated player's answer to its next
 * session. Kith never changes the table: its seats stay this site's. Unbound
 * or unreachable, Kith shows nothing and the table plays on.
 *
 *   - `GET /api/tables/<id>/kith/` → `{ table }`: the Kith table, or null.
 *   - `PUT /api/tables/<id>/kith/` `{ link }` → the GM links a Kith table they
 *     run (its kith.town address), or unlinks it (`link` blank or null).
 *   - `PUT /api/tables/<id>/kith/answer/` `{ sessionId, intent }` → in, maybe or
 *     out for the Kith table's next session; answers the table again.
 *
 * When the GM reads or links a Kith table they run and Kith names its Discord
 * channel, that channel is bound to this table's campaign (as `/duality bind`
 * would), so rolls there give the campaign Fear without a second step.
 *
 *   - `PUT /api/tables/<id>/kith/character/` `{ characterId }` → a seated player's
 *     character at this table goes on their Kith roster seat: its name, and its
 *     sheet's address unless they made it private. Kith refusing (not a player
 *     there) or away answers `{ synced: false }`; the table plays on.
 *   - `POST /api/tables/<id>/kith/stop/` → the stop sign, pressed on Kith, which
 *     runs it for every site: it posts the alert in the table's Discord without
 *     the presser's name and tells whoever runs the table who it was.
 */

import type { KithBinding, ManagedTable } from 'kithtown/client'
import {
  answerKithSession,
  KITH_INTENTS,
  type KithIntent,
  KithRefusal,
  kithTableOf,
  linkKithTable,
  pressKithStop,
  siteGateway,
  syncKithSeat,
} from 'kithtown/worker/kith'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'

/** What linking, or answering, refuses with. */
export const KITH_REFUSALS = {
  notALink: 'That is not a Kith.town table’s address: copy it from the table’s page on kith.town',
  unreachable: 'Kith.town can’t be reached just now: try again in a moment',
  notFound: 'Kith.town has no such table you can see, or can’t be reached just now',
  notYours: 'Only someone who runs that table on Kith.town can link this table to it',
  notLinked: 'This table is not linked to a Kith.town table',
  notNext: 'That is not the Kith.town table’s next session',
  stopUnreachable:
    'Kith.town couldn’t take the stop sign just now. Please tell the table yourself, out loud or in Discord',
} as const

const CHARACTER_ID = /^[A-Za-z0-9_-]{1,64}$/
const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/

/** The live table's row, as far as Kith is concerned. */
export type KithRow = {
  id: string
  owner_id: string
  campaign_id: string
  kith_campaign_id: string | null
}

/**
 * Bind the Kith table's Discord channel to this table's campaign, for the GM
 * who runs it on Kith: the same row `/duality bind` writes (apps/discord-bot
 * `play.ts`), written only when it would change. Best effort: a table plays on
 * whether or not the channel is bound.
 */
export async function bindKithChannel(
  sql: Sql,
  row: KithRow,
  table: ManagedTable | null,
  now: number = Date.now(),
): Promise<void> {
  if (table === null || !table.runs || table.channel === null) return
  const { channelId, guildId } = table.channel
  try {
    const bound = await sql.first<{
      account_id: string
      campaign_id: string
      guild_id: string | null
    }>(
      'select account_id, campaign_id, guild_id from discord_channels where channel_id = ?',
      channelId,
    )
    if (
      bound?.account_id === row.owner_id &&
      bound.campaign_id === row.campaign_id &&
      bound.guild_id === guildId
    )
      return
    await sql.run(
      `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
       values (?, ?, ?, ?, ?)
       on conflict (channel_id) do update set guild_id = excluded.guild_id,
         account_id = excluded.account_id, campaign_id = excluded.campaign_id,
         created_at = excluded.created_at`,
      channelId,
      guildId,
      row.owner_id,
      row.campaign_id,
      now,
    )
  } catch {
    // Not bound this time; the GM can still `/duality bind` by hand.
  }
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > 4 * 1024) return null
  try {
    const x = JSON.parse(text)
    return x !== null && typeof x === 'object' && !Array.isArray(x) ? x : null
  } catch {
    return null
  }
}

/** A kit refusal as this site answers it: its own words, the kit's status. */
function refused(error: unknown, words: Partial<Record<string, string>> = {}): Response {
  if (!(error instanceof KithRefusal)) throw error
  const message =
    error.code === 'kith'
      ? error.message
      : (words[error.code] ?? KITH_REFUSALS[error.code as keyof typeof KITH_REFUSALS])
  return json({ errorMessage: message }, error.status)
}

/** The Kith table, as `me` sees it there, or null with none linked or Kith away. */
async function read(
  row: KithRow,
  me: Identity,
  kith: KithBinding | undefined,
): Promise<ManagedTable | null> {
  if (row.kith_campaign_id === null || kith === undefined) return null
  return kithTableOf(siteGateway(kith, me.discordId), row.kith_campaign_id)
}

/**
 * `/api/tables/<id>/kith*` for the GM (`isGm`) or a seated player (`seated`):
 * the caller has already found the row and who may open the table.
 */
export async function handleKith(
  request: Request,
  sql: Sql,
  me: Identity,
  row: KithRow,
  sub: string | undefined,
  rights: { isGm: boolean; seated: boolean },
  kith: KithBinding | undefined,
): Promise<Response | null> {
  const method = request.method
  if (!rights.isGm && !rights.seated) return json({ errorMessage: 'No such table' }, 404)

  if (sub === undefined && method === 'GET') {
    const table = await read(row, me, kith)
    if (rights.isGm) await bindKithChannel(sql, row, table)
    return json({ table })
  }

  if (sub === undefined && method === 'PUT') {
    if (!rights.isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const b = await body(request)
    if (b === null || (b.link !== null && typeof b.link !== 'string'))
      return json({ errorMessage: KITH_REFUSALS.notALink }, 400)
    const link = typeof b.link === 'string' ? b.link.trim() : ''
    if (link === '') {
      await sql.run('update live_tables set kith_campaign_id = null where id = ?', row.id)
      return json({ table: null })
    }
    let table: ManagedTable
    try {
      table = await linkKithTable(kith, me.discordId, link)
    } catch (error) {
      return refused(error)
    }
    await sql.run(
      'update live_tables set kith_campaign_id = ? where id = ?',
      table.campaignId,
      row.id,
    )
    await bindKithChannel(sql, row, table)
    return json({ table })
  }

  if (sub === 'answer' && method === 'PUT') {
    const b = await body(request)
    const sessionId = b?.sessionId
    const intent = b?.intent
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId))
      return json({ errorMessage: KITH_REFUSALS.notNext }, 400)
    if (typeof intent !== 'string' || !KITH_INTENTS.has(intent))
      return json({ errorMessage: 'Say in, maybe or out' }, 400)
    try {
      const table = await answerKithSession(
        kith,
        me.discordId,
        row.kith_campaign_id,
        sessionId,
        intent as KithIntent,
      )
      return json({ table })
    } catch (error) {
      return refused(error)
    }
  }

  if (sub === 'character' && method === 'PUT') {
    if (!rights.seated) return json({ errorMessage: 'Only a seated player can do that' }, 403)
    const characterId = (await body(request))?.characterId
    if (typeof characterId !== 'string' || !CHARACTER_ID.test(characterId))
      return json({ errorMessage: 'No such character' }, 400)
    if (row.kith_campaign_id === null) return json({ errorMessage: KITH_REFUSALS.notLinked }, 404)
    const saved = await sql.first<{ body: string }>(
      'select body from characters where account_id = ? and id = ? and deleted_at is null',
      me.accountId,
      characterId,
    )
    if (!saved) return json({ errorMessage: 'No such character' }, 404)
    const character = JSON.parse(saved.body) as { name?: unknown; private?: unknown }
    const name = typeof character.name === 'string' ? character.name.trim() : ''
    const sheetUrl =
      character.private === true
        ? null
        : new URL(`/build/c/${characterId}/`, new URL(request.url).origin).href
    return json({
      synced: await syncKithSeat(kith, me.discordId, row.kith_campaign_id, { name, sheetUrl }),
    })
  }

  if (sub === 'stop' && method === 'POST') {
    try {
      return json({ stop: await pressKithStop(kith, me.discordId, row.kith_campaign_id) })
    } catch (error) {
      return refused(error, { unreachable: KITH_REFUSALS.stopUnreachable })
    }
  }
  return null
}
