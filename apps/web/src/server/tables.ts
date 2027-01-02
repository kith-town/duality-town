/**
 * Live tables (docs/adr/004-live-table.md): the doors to a campaign's room.
 * The shared database says who sits at which table (`migrations/0004_live_tables.sql`);
 * the room (`./table/durable.ts`) holds what the table shares while it plays.
 *
 *   - `POST /api/tables/` `{ campaignId, name, createdAt, fear, countdowns }` → the GM opens
 *     (or opens again) the table for one of their campaigns; answers it with its invite.
 *   - `/api/tables/<id>/stop/` → the stop sign (`./stop.ts`).
 *   - `GET /api/tables/<id>/rolls/?before=<roll id>` → the campaign's rolls made before that one.
 *   - `GET /api/tables/<id>/socket/` (WebSocket) → the room, for the GM or a seated
 *     player; served by the Worker ahead of Astro (`src/worker.ts`).
 *
 * Every other address is the kit's, the same on every game site (`answerCampaigns` of
 * `kithtown/kith/worker` lists them): an invite and joining by it, leaving, removing, renaming,
 * handing over, a new invite, deleting, and what Kith.town keeps of it. `GET /api/tables/` answers
 * `{ tables, away, awaySeats }`: the tables this account runs or sits at, and those hidden with
 * their Kith.town campaign (`./kithAway.ts`), which every other door answers as if not there.
 * `GET /api/tables/waiting/` is what the header counts.
 */

import type { RelayBinding } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import { answerCampaigns, type WaitUntil } from 'kithtown/kith/worker'
import { toRoom } from 'kithtown/kith/worker/rooms'
import type { TableInfo } from '../table/protocol'
import { readClientMessage } from '../table/protocol'
import { type Identity, json, sameOrigin } from './auth/index'
import type { SavedSql, Sql } from './db'
import { editedCharacters } from './gmEdited'
import { notAway } from './kithAway'
import { kept } from './kithName'
import { mayKeepNew } from './kithStart'
import { type KithDeps, kithOf } from './kithTables'
import { CAMPAIGN_ID, MAX_TABLES, nameOf, randomToken, tableId } from './newTable'
import { readObject } from './readObject'
import { handleStop } from './stop'
import type { TableRoomApi } from './table/api'

export const TABLES_PATH = '/api/tables'
export const MAX_SEATS = 12

/** A table's room as this code reaches it: its RPC methods and its socket door. */
export type TableRoomStub = {
  [K in keyof TableRoomApi]: (...a: Parameters<TableRoomApi[K]>) => Promise<unknown>
} & {
  fetch(request: Request): Promise<Response>
}
export type TableRooms = (id: string) => TableRoomStub

type Row = {
  id: string
  owner_id: string
  campaign_id: string
  invite: string
  name: string
  gm_name: string
  kith_campaign_id: string | null
  /** Of Kith.town's copy (`./kithTables.ts`), when there is one: its invite, null with none, and who waits. */
  copied?: number | null
  kith_invite?: string | null
  waiting?: string | null
}

/** A table with what its page needs of the copy. */
const TABLE = `select t.id, t.owner_id, t.campaign_id, t.invite, t.name, t.gm_name,
    k.kith_campaign_id,
    iif(k.link is null, null, k.number) as copied,
    iif(k.link is null, null, json_extract(k.copy, '$.invite')) as kith_invite, k.waiting
  from live_tables t left join kith_campaigns k on k.id = t.id`

function info(row: Row, me: string): TableInfo {
  const gm = row.owner_id === me
  // Kith.town's invite once it keeps the campaign; this site's own old one still works.
  const invite = row.copied ? row.kith_invite : row.invite
  const waiting = JSON.parse(row.waiting ?? '[]') as { person: string; name: string }[]
  return {
    id: row.id,
    name: row.name,
    role: gm ? 'gm' : 'player',
    gmName: row.gm_name,
    ...(row.kith_campaign_id ? { kithCampaignId: row.kith_campaign_id } : {}),
    ...(waiting.length > 0
      ? {
          // Whom it is, their Discord id maybe, is for the GM's "Remove" alone.
          waiting: waiting.map(({ person, name }, i) => ({
            person: gm ? person : `${i}`,
            name: name.trim() || 'Someone'
          }))
        }
      : {}),
    ...(gm
      ? { campaignId: row.campaign_id, ...(invite ? { invite } : {}) }
      : { playing: row.campaign_id })
  }
}

/** The answer for an `/api/tables*` request, or `null` for a path that is not one. */
export async function handleTables(
  request: Request,
  sql: SavedSql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms,
  now = Date.now(),
  kith?: KithBinding,
  /** The request's `waitUntil`: work that outlives the answer. */
  waitUntil?: WaitUntil,
  /** The site's own bot, for a stop sign Kith.town did not post. */
  bot?: RelayBinding
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== TABLES_PATH && !path.startsWith(`${TABLES_PATH}/`)) return null
  const method = request.method
  if (method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  const deps: KithDeps = { sql, rooms, kith, waitUntil }
  const campaigns = kithOf(deps, { deleted: true })

  if (me !== null && path === TABLES_PATH && method === 'POST') return open(request, deps, me, now)
  // `/kith/stop/` is where a page from before this answer still open presses it.
  const stop = /^\/([a-z0-9]{8,40})\/(?:kith\/)?stop$/.exec(path.slice(TABLES_PATH.length))?.[1]
  if (me !== null && stop !== undefined) {
    const [role, row] = await Promise.all([
      campaigns.role(me, stop),
      sql.first<Row>(`${TABLE} where t.id = ?`, stop)
    ])
    if (role === null || row === null) return json({ errorMessage: 'No such campaign' }, 404)
    // A room set up in the shared database alone opens first, so it knows who presses.
    return handleStop(request, sql, me, row, rooms(stop), kith, bot, waitUntil, () =>
      wake(sql, stop, rooms)
    )
  }
  const rolled = /^\/([a-z0-9]{8,40})\/rolls$/.exec(path.slice(TABLES_PATH.length))?.[1]
  if (me !== null && rolled !== undefined && method === 'GET') {
    if ((await campaigns.role(me, rolled)) === null)
      return json({ errorMessage: 'No such campaign' }, 404)
    return json(
      (await rooms(rolled).rollPage(url.searchParams.get('before') ?? undefined)) as object
    )
  }
  return answerCampaigns(request, {
    campaigns,
    path: TABLES_PATH,
    me,
    async show(id, { accountId }) {
      const row = await sql.first<Row>(`${TABLE} where t.id = ?`, id)
      return row && info(row, accountId)
    },
    list: ({ accountId }) => list(sql, accountId),
    edits: ({ accountId }) => editedCharacters(sql, accountId)
  })
}

async function list(sql: Sql, me: string): Promise<object> {
  const [rows, away, awaySeats] = await Promise.all([
    sql.all<Row>(
      `${TABLE} where ${notAway('t')} and (t.owner_id = ? or exists (select 1 from table_seats s
         where s.table_id = t.id and s.account_id = ?)) order by t.name`,
      me,
      me
    ),
    sql.all<{ campaign_id: string }>(
      `select t.campaign_id from live_tables t where t.owner_id = ? and not ${notAway('t')}`,
      me
    ),
    sql.all<{ id: string }>(
      `select t.id from live_tables t join table_seats s on s.table_id = t.id
       where s.account_id = ? and not ${notAway('t')}`,
      me
    )
  ])
  return {
    tables: rows.map(r => info(r, me)),
    away: away.map(r => r.campaign_id),
    awaySeats: awaySeats.map(r => r.id)
  }
}

/** Work that outlives the answer where the request can keep it alive. */
async function after(work: Promise<unknown>, waitUntil?: WaitUntil): Promise<void> {
  if (waitUntil) waitUntil(work)
  else await work
}

async function open(
  request: Request,
  deps: KithDeps,
  me: Identity,
  now: number
): Promise<Response> {
  const { sql, rooms, waitUntil } = deps
  const b = await readObject(request, 32 * 1024)
  const campaignId = b?.campaignId
  if (typeof campaignId !== 'string' || !CAMPAIGN_ID.test(campaignId))
    return json({ errorMessage: 'Not a campaign' }, 400)
  // A new table's; one opened again keeps its own, which only a saved rename changes.
  const name = typeof b?.name === 'string' ? kept(b.name) : ''
  // The table starts from the GM's own Fear and countdowns, checked as a socket's would be.
  const fear = readClientMessage(JSON.stringify({ type: 'fear', fear: b?.fear }))
  const countdowns = readClientMessage(
    JSON.stringify({ type: 'countdowns', countdowns: b?.countdowns ?? [] })
  )
  if (fear?.type !== 'fear' || countdowns?.type !== 'countdowns')
    return json({ errorMessage: 'Not a campaign' }, 400)

  const opened = () =>
    sql.first<Row>(`${TABLE} where t.owner_id = ? and t.campaign_id = ?`, me.accountId, campaignId)
  let row = await opened()
  // Deleted, or another GM's by now: this page is an old one.
  const gone = await sql.first(
    'select 1 from campaigns where account_id = ? and id = ? and deleted_at is not null',
    me.accountId,
    campaignId
  )
  if (gone) return json({ errorMessage: 'You don’t run this campaign any more' }, 410)
  if (row && (await kithOf(deps).isAway(row.id)))
    return json({ errorMessage: 'This campaign is hidden with its Kith.town campaign' }, 409)
  if (!row) {
    // Never saved to the account, so nothing has asked yet whether they may start one.
    const saved = await sql.first(
      'select 1 from campaigns where account_id = ? and id = ?',
      me.accountId,
      campaignId
    )
    const createdAt = b?.createdAt ?? now
    const refusal = saved === null && (await mayKeepNew(deps, me, createdAt))
    if (refusal) return refusal
    const count = await sql.first<{ n: number }>(
      'select count(*) as n from live_tables where owner_id = ?',
      me.accountId
    )
    if ((count?.n ?? 0) >= MAX_TABLES)
      return json(
        { errorMessage: `An account runs ${MAX_TABLES} campaigns with players at most` },
        409
      )
    row = {
      id: tableId(),
      owner_id: me.accountId,
      campaign_id: campaignId,
      invite: randomToken(18),
      name,
      gm_name: nameOf(me),
      kith_campaign_id: null
    }
    // The saved campaign's name, over the page's, which may be an old copy.
    const made = await sql.first<{ name: string }>(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
       values (?1, ?2, ?3, ?4, coalesce((select nullif(substr(trim(json_extract(body, '$.name')), 1, 80), '')
           from campaigns where account_id = ?2 and id = ?3 and deleted_at is null and json_valid(body)
         ), ?5), ?6, ?7)
       on conflict do nothing returning name`,
      row.id,
      row.owner_id,
      row.campaign_id,
      row.invite,
      row.name,
      row.gm_name,
      now
    )
    // Pressed twice, the other may have opened it while Kith was asked.
    row = made ? { ...row, name: made.name } : ((await opened()) ?? row)
  } else {
    row = { ...row, gm_name: nameOf(me) }
    await sql.run('update live_tables set gm_name = ? where id = ?', row.gm_name, row.id)
  }
  await rooms(row.id).open({
    id: row.id,
    gm: { accountId: me.accountId, name: row.gm_name },
    // Never the page's own, which may be an old one; the GM's screen follows it from here.
    name: row.name || name,
    fear: fear.fear,
    countdowns: countdowns.countdowns
  })
  // Not on Kith.town yet: linked after the answer, so opening never waits on Kith.
  if (row.kith_campaign_id === null) await after(kithOf(deps).link(row.id), waitUntil)
  return json(info(row, me.accountId))
}

/** `/api/tables/<id>/socket/`: the table id, or null for any other path. */
export function socketTableId(pathname: string): string | null {
  const m = /^\/api\/tables\/([a-z0-9]{8,40})\/socket\/?$/.exec(pathname)
  return m?.[1] ?? null
}

/**
 * The GM's or a seated player's socket to the table's room; anyone else, or
 * another site's page, a 403. The one place the Worker decides who may connect.
 */
export async function tableSocket(
  request: Request,
  id: string,
  sql: Sql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms
): Promise<Response> {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
    return new Response(null, { status: 426 })
  // A browser always sends Origin on a WebSocket: another site's page cannot ride the cookie.
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const me = await who(request)
  if (me === null) return new Response(null, { status: 403 })
  const allowed = await sql.first(
    `select 1 from live_tables t where t.id = ? and ${notAway('t')} and (t.owner_id = ?
       or exists (select 1 from table_seats s where s.table_id = t.id and s.account_id = ?))`,
    id,
    me.accountId,
    me.accountId
  )
  if (!allowed) return new Response(null, { status: 403 })
  await wake(sql, id, rooms)
  // The room trusts the member `toRoom` names; it overwrites whatever the browser sent.
  const res = await rooms(id).fetch(toRoom(request, me.accountId))
  // Hidden while they were connecting: sent away like whoever was there already.
  if (await sql.first(`select 1 from live_tables t where t.id = ? and not ${notAway('t')}`, id))
    await rooms(id).sendAway()
  return res
}

/**
 * The room as the shared database has it, for a table set up there alone: it
 * opens with the table's name and GM, Fear 0, and every seat in `table_seats`.
 * A room that is open already is left as it is.
 */
export async function wake(sql: Sql, id: string, rooms: TableRooms): Promise<void> {
  const [t, seats] = await Promise.all([
    sql.first<{ owner_id: string; name: string; gm_name: string }>(
      'select owner_id, name, gm_name from live_tables where id = ?',
      id
    ),
    sql.all<{ account_id: string; name: string | null }>(
      `select s.account_id, a.name from table_seats s join accounts a on a.account_id = s.account_id
       where s.table_id = ? order by s.joined_at`,
      id
    )
  ])
  if (!t) return
  await rooms(id).ensure(
    { id, gm: { accountId: t.owner_id, name: t.gm_name }, name: t.name, fear: 0, countdowns: [] },
    seats.map(s => ({ accountId: s.account_id, name: s.name ?? 'Player' }))
  )
}

/** A deleted character comes off every table its player brought it to; they keep their seats. */
export async function dropFromTables(
  sql: Sql,
  accountId: string,
  characterId: string,
  rooms: TableRooms
): Promise<void> {
  const seats = await sql.all<{ table_id: string }>(
    'select table_id from table_seats where account_id = ?',
    accountId
  )
  await Promise.all(seats.map(s => rooms(s.table_id).dropCharacter(accountId, characterId)))
}
