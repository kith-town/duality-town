/**
 * A live table run on Kith (docs/adr/006-kith-managed-tables.md): the Kith
 * campaign it is linked to, read through Kith's gateway (`KITH`, a service
 * binding) as whoever is looking, and a seated player's answer to its next
 * session. Who runs it and sits there comes with the copy instead (`./kithCopy.ts`).
 * Unbound or unreachable, Kith shows nothing and the table plays on. When its GM opens it,
 * the Discord channel its copy names is bound to it again (`./kithChannel.ts`): of two
 * campaigns that share one, the last opened has it.
 *
 *   - `GET /api/tables/<id>/kith/` → `{ table }`: the Kith table, or null.
 *     With `?again`, a page already open reads it again: a channel another campaign has stays there.
 *   - `GET` also answers `off`: its GM took the table off Kith.town for good.
 *   - `GET /api/tables/<id>/kith/safety/` → `{ safety }`: the lines and veils and codes of
 *     conduct Kith.town keeps for it, or null while it isn't there. `POST` with a
 *     `SafetyChange` (a line or veil added or taken off, a suggestion) makes it first.
 *     Never logged: nobody is told who added a line.
 *   - `PUT /api/tables/<id>/kith/hide/` `{ hidden }` → the GM hides the table's
 *     Kith.town section from every page here (`kith_hidden`), or shows it again;
 *     the table stays run on Kith.town. Hidden, `GET` answers `{ table: null, hidden: true, stop }`,
 *     `stop` for a page open from before the stop sign had its own place (`./stop.ts`).
 *   - `PUT /api/tables/<id>/kith/answer/` `{ sessionId, intent }` → in, maybe or
 *     out for the Kith table's next session; answers the table again.
 *
 *   - `PUT /api/tables/<id>/kith/character/` → a seated player's character at this
 *     table goes on their Kith roster seat, or comes off it (`./kithCharacter.ts`),
 *     should the room's own word of it have missed. Kith refusing (not a player
 *     there) or away answers `{ synced: false }`; the table plays on.
 */

import type { KithBinding, ManagedTable, ManagedTableMissing } from 'kithtown/client'
import type { CampaignCardWaiting } from 'kithtown/kith/ui/campaign-card'
import {
  answerKithSession,
  KITH_INTENTS,
  type KithIntent,
  KithRefusal,
  kithSafety,
  readKithTable,
  safetyChangeOf,
  siteGateway
} from 'kithtown/kith/worker'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { bindKithChannel } from './kithChannel'
import { heldCopy } from './kithCopy'
import type { TableRoomStub } from './tables'

/** What answering refuses with. */
export const KITH_REFUSALS = {
  unreachable: 'Kith.town can’t be reached just now: try again in a moment',
  notLinked: 'This campaign is not linked to Kith.town',
  unmet: 'Kith.town doesn’t have you in this campaign yet: ask your GM for its invite',
  notNext: 'That is not the campaign’s next session on Kith.town'
} as const

/** The longest suggestion, with every character escaped. */
const SAFETY_BODY = 16 * 1024
const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/

/** Why a table's page has no Kith.town side to show: the kit card's words for it (`waiting`). */
export type KithWhy = Exclude<CampaignCardWaiting, 'loading'>

/** The live table's row, as far as Kith is concerned. */
export type KithRow = {
  id: string
  owner_id: string
  campaign_id: string
  kith_campaign_id: string | null
  /** The Kith table Kith made when this site asked (`./kithLink.ts`); '' for a table never to ask. */
  kith_asked_id?: string | null
}

/** Whether the table's GM hid its Kith.town section (`kith_hidden`); it stays run there. */
async function kithHidden(
  sql: Sql,
  row: { owner_id: string; campaign_id: string }
): Promise<boolean> {
  return (
    (await sql.first(
      'select 1 as hidden from kith_hidden where account_id = ? and campaign_id = ?',
      row.owner_id,
      row.campaign_id
    )) !== null
  )
}

/** Whether its GM took live table `row`'s campaign off Kith.town for good (`kith_off`). */
async function offKith(sql: Sql, row: { owner_id: string; campaign_id: string }): Promise<boolean> {
  return (
    (await sql.first(
      'select 1 as off from kith_off where account_id = ? and campaign_id = ?',
      row.owner_id,
      row.campaign_id
    )) !== null
  )
}

async function body(
  request: Request,
  most: number = 4 * 1024
): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > most) return null
  try {
    const x = JSON.parse(text)
    return x !== null && typeof x === 'object' && !Array.isArray(x) ? x : null
  } catch {
    return null
  }
}

/** A kit refusal as this site answers it: its own words, the kit's status. */
function refused(error: unknown): Response {
  if (!(error instanceof KithRefusal)) throw error
  const message =
    error.code === 'kith' ? error.message : KITH_REFUSALS[error.code as keyof typeof KITH_REFUSALS]
  return json({ errorMessage: message }, error.status)
}

/** The Kith table, as `me` sees it there, or why not: Kith away (or none linked), or refusing. */
async function read(
  row: KithRow,
  me: Identity,
  kith: KithBinding | undefined
): Promise<ManagedTable | ManagedTableMissing> {
  if (row.kith_campaign_id === null || kith === undefined) return 'away'
  return readKithTable(siteGateway(kith, me.discordId), row.kith_campaign_id)
}

/** The table to show, null whatever the reason there is none. */
const shown = (got: ManagedTable | ManagedTableMissing): ManagedTable | null =>
  typeof got === 'string' ? null : got

/**
 * What the page is told: the table, or why there is none (`KithWhy`), for the kit's card
 * to say. A table that Kith.town was never to be asked for has nothing to say.
 */
async function answer(sql: Sql, row: KithRow, got: ManagedTable | ManagedTableMissing) {
  if (typeof got !== 'string') return { table: got }
  if (await offKith(sql, row)) return { table: null, off: true }
  const why: KithWhy | undefined =
    row.kith_campaign_id !== null
      ? got === 'away'
        ? 'away'
        : 'unseated'
      : row.kith_asked_id === ''
        ? undefined
        : 'setup'
  return { table: null, ...(why && { why }) }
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
  room: Pick<TableRoomStub, 'tellKith'>
): Promise<Response | null> {
  const method = request.method
  if (!rights.isGm && !rights.seated) return json({ errorMessage: 'No such campaign' }, 404)

  if (sub === undefined && method === 'GET') {
    const got = await read(row, me, kith)
    const table = shown(got)
    // The campaign opened last has a channel two share, so a page left open takes none back.
    const again = new URL(request.url).searchParams.has('again')
    const held = rights.isGm ? await heldCopy(sql, row.id) : null
    if (held)
      await bindKithChannel(sql, row, held.copy.channel, { again, number: held.number }).catch(
        error => console.warn('[kith] a channel was not bound', row.id, error)
      )
    // Hidden by its GM: nobody's page shows it.
    if (await kithHidden(sql, row))
      return json({
        table: null,
        hidden: true,
        stop: table !== null && (table.member || table.runs)
      })
    return json(await answer(sql, row, got))
  }

  if (sub === 'hide' && method === 'PUT') {
    if (!rights.isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const b = await body(request)
    if (b === null || typeof b.hidden !== 'boolean')
      return json({ errorMessage: 'Say whether to hide it' }, 400)
    if (b.hidden)
      await sql.run(
        `insert into kith_hidden (account_id, campaign_id, hidden_at) values (?, ?, ?)
         on conflict (account_id, campaign_id) do update set hidden_at = excluded.hidden_at`,
        row.owner_id,
        row.campaign_id,
        Date.now()
      )
    else
      await sql.run(
        'delete from kith_hidden where account_id = ? and campaign_id = ?',
        row.owner_id,
        row.campaign_id
      )
    const got = await read(row, me, kith)
    const table = shown(got)
    if (b.hidden)
      return json({
        table: null,
        hidden: true,
        stop: table !== null && (table.member || table.runs)
      })
    return json(await answer(sql, row, got))
  }

  if (sub === 'safety' && (method === 'GET' || method === 'POST')) {
    const change = method === 'POST' ? safetyChangeOf(await body(request, SAFETY_BODY)) : null
    if (method === 'POST' && change === null)
      return json({ errorMessage: 'Write something first, and keep it short' }, 400)
    if (row.kith_campaign_id === null && change === null) return json({ safety: null })
    try {
      return json({ safety: await kithSafety(kith, me.discordId, row.kith_campaign_id, change) })
    } catch (error) {
      // Never Kith.town's "Sign in first" to somebody signed in here, whom it has never met.
      if (error instanceof KithRefusal && error.code === 'kith' && error.status === 401)
        return json({ errorMessage: KITH_REFUSALS.unmet }, 404)
      return refused(error)
    }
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
        intent as KithIntent
      )
      return json({ table })
    } catch (error) {
      return refused(error)
    }
  }

  if (sub === 'character' && method === 'PUT') {
    if (!rights.seated) return json({ errorMessage: 'Only a seated player can do that' }, 403)
    if (row.kith_campaign_id === null) return json({ errorMessage: KITH_REFUSALS.notLinked }, 404)
    return json({ synced: (await room.tellKith(me.accountId)) === true })
  }

  return null
}
