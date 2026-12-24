/**
 * Live tables (docs/adr/004-live-table.md): the doors to a campaign's room.
 * The shared database says who sits at which table (`migrations/0004_live_tables.sql`);
 * the room (`./table/durable.ts`) holds what the table shares while it plays.
 *
 *   - `GET /api/tables/` → `{ tables, away }`: the tables this account runs or sits at, and
 *     its own campaigns hidden with their Kith.town campaign (`./kithAway.ts`), which every
 *     other door here answers as if they were not there.
 *   - `POST /api/tables/` `{ campaignId, name, createdAt, fear, countdowns }` → the GM opens
 *     (or opens again) the table for one of their campaigns; answers it with its invite.
 *   - `GET /api/tables/join/<invite>/` → `{ name, gmName, joined }`: what an invite is for, before
 *     anybody takes a seat. The one answer that needs no sign-in: the link is the way in.
 *   - `POST /api/tables/join/` `{ invite }` → a player takes a seat; answers the table.
 *   - `POST /api/tables/<id>/invite/` → the GM makes a new invite; the old one stops working.
 *   - `PUT /api/tables/<id>/name/` `{ name }` → the GM renames the campaign; answers the table.
 *   - `DELETE /api/tables/<id>/` → the GM closes the table, or a player leaves it.
 *   - `DELETE /api/tables/<id>/seats/<accountId>/` → the GM removes a player.
 *   - `/api/tables/<id>/stop/` → the stop sign (`./stop.ts`).
 *   - `/api/tables/<id>/kith/…` → the Kith table it is linked to (`./kith.ts`).
 *   - `GET /api/tables/<id>/socket/` (WebSocket) → the room, for the GM or a seated
 *     player; served by the Worker ahead of Astro (`src/worker.ts`).
 *
 * Joining, leaving, removing, renaming, a new invite and closing change a campaign linked to
 * Kith.town there first, and wait while it can't be reached (`./kithChange.ts`).
 *
 * Everything else needs sign-in: a table is people, and people are accounts.
 */

import type { RelayBinding } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import { toRoom } from 'kithtown/kith/worker/rooms'
import { readClientMessage } from '../table/protocol'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'
import { handleKith } from './kith'
import { isAway, notAway } from './kithAway'
import { askKith, CHANGE_REFUSALS, DELETE, LEAVE, notChanged, personOn } from './kithChange'
import { comeIn, heldCopy, settle } from './kithCopy'
import { type KithDeps, linkUp, NAMING_MS } from './kithLink'
import { kept } from './kithName'
import { leaveSeat, noteOff } from './kithSeats'
import { mayKeepNew } from './kithStart'
import { CAMPAIGN_ID, MAX_TABLES, nameOf, randomToken, tableId } from './newTable'
import { handleStop } from './stop'
import type { TableRoomApi } from './table/api'
import { closeTable } from './tableClose'

export const TABLES_PATH = '/api/tables'
export const MAX_SEATS = 12

/** A table's room as this code reaches it: its RPC methods and its socket door. */
export type TableRoomStub = {
  [K in keyof TableRoomApi]: (...a: Parameters<TableRoomApi[K]>) => Promise<unknown>
} & {
  fetch(request: Request): Promise<Response>
}
export type TableRooms = (id: string) => TableRoomStub

export type TableInfo = {
  id: string
  name: string
  role: 'gm' | 'player'
  gmName: string
  /** The GM's own: which campaign the table is for, and its invite, unless Kith.town has none for it now. */
  campaignId?: string
  invite?: string
  /** Players Kith.town has on it who have not signed in here yet, so they have no seat. */
  waiting?: { person: string; name: string }[]
  /** A player's: its GM's campaign, so that page's address, shared by the GM or Kith.town, finds theirs. */
  playing?: string
  /** The Kith table it is linked to (docs/adr/006-kith-managed-tables.md), when it is. */
  kithCampaignId?: string
}

/** An invite as its page shows it, before a seat is taken. */
export type Invited = { name: string; gmName: string; joined: boolean }

type Row = {
  id: string
  owner_id: string
  campaign_id: string
  invite: string
  name: string
  gm_name: string
  kith_campaign_id: string | null
  kith_asked_id: string | null
  /** When Kith.town last took a name of it. */
  name_taken_at?: number | null
  /** Of Kith.town's copy (`./kithCopy.ts`), when there is one: its invite, null with none, and who waits. */
  copied?: number | null
  kith_invite?: string | null
  waiting?: string | null
}

/** A table with what its page needs of the copy. */
const TABLE = `select t.*, k.number as copied, json_extract(k.copy, '$.invite') as kith_invite, k.waiting
  from live_tables t left join kith_copies k on k.table_id = t.id`

const ID = /^[a-z0-9]{8,40}$/
const INVITE = /^[A-Za-z0-9_-]{16,64}$/

const noStore = { 'cache-control': 'no-store' }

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

/** The table as `me` sees it now, after a change. */
async function infoNow(sql: Sql, id: string, me: string): Promise<Response> {
  const row = await sql.first<Row>(`${TABLE} where t.id = ?`, id)
  return row ? json(info(row, me)) : json({ errorMessage: 'No such campaign' }, 404)
}

/** The answer for an `/api/tables*` request, or `null` for a path that is not one. */
export async function handleTables(
  request: Request,
  sql: Sql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms,
  now = Date.now(),
  kith?: KithBinding,
  /** The request's `waitUntil`: work that outlives the answer (a Kith seat). */
  waitUntil?: (work: Promise<unknown>) => void,
  /** The site's own bot, for a stop sign Kith.town did not post. */
  bot?: RelayBinding
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== TABLES_PATH && !path.startsWith(`${TABLES_PATH}/`)) return null
  const parts = path
    .slice(TABLES_PATH.length + 1)
    .split('/')
    .filter(Boolean)
  const method = request.method
  if (method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (parts.length === 2 && parts[0] === 'join' && method === 'GET')
    return invited(sql, parts[1] ?? '', me)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)

  const deps: KithDeps = { sql, rooms, kith }
  if (parts.length === 0) {
    if (method === 'GET') {
      await comeIn(sql, rooms, me)
      return list(sql, me.accountId)
    }
    if (method === 'POST') return open(request, deps, me, now, waitUntil)
    return null
  }
  if (parts.length === 1 && parts[0] === 'join' && method === 'POST')
    return join(request, deps, me, now)

  const [id = '', sub, accountId, ...rest] = parts
  if (!ID.test(id)) return json({ errorMessage: 'No such campaign' }, 404)
  const row = await sql.first<Row>(`${TABLE} where t.id = ?`, id)
  if (!row) return json({ errorMessage: 'No such campaign' }, 404)
  const isGm = row.owner_id === me.accountId
  // A page open since before it was hidden may still delete the campaign: its table goes with it.
  const closing = isGm && sub === undefined && method === 'DELETE'
  if (!closing && (await isAway(sql, row.kith_campaign_id)))
    return json({ errorMessage: 'No such campaign' }, 404)

  if (sub === undefined && method === 'DELETE') {
    // The Campaigns app closes a table only as its campaign is deleted.
    const asked = await askKith(deps, me, id, isGm ? DELETE : LEAVE)
    if (typeof asked !== 'string') return notChanged(asked)
    if (isGm) await closeTable(sql, rooms, id)
    else {
      const seat = { tableId: id, accountId: me.accountId }
      const ended = (await heldCopy(sql, id))?.copy.state === 'ended'
      if (asked === 'alone' && ended) await noteOff(sql, seat, now)
      await leaveSeat(sql, rooms, seat, now)
    }
    return new Response(null, { status: 204, headers: noStore })
  }
  if (sub === 'invite' && accountId === undefined && method === 'POST') {
    if (!isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const asked = await askKith(deps, me, id, copy => ({
      change: 'new-invite',
      replaces: copy.invite
    }))
    if (asked === 'alone')
      await sql.run('update live_tables set invite = ? where id = ?', randomToken(18), id)
    return typeof asked === 'string' ? infoNow(sql, id, me.accountId) : notChanged(asked)
  }
  if (sub === 'name' && accountId === undefined && method === 'PUT') {
    if (!isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const said = (await body(request))?.name
    const name = typeof said === 'string' ? kept(said) : ''
    if (name === '') return json({ errorMessage: 'A campaign needs a name' }, 400)
    const asked = await askKith(deps, me, id, () => ({ change: 'rename', name }))
    // Its GM's own: their saved campaign, which names it, is renamed by the page.
    if (asked === 'alone') {
      await sql.run('update live_tables set name = ? where id = ?', name, id)
      await rooms(id).rename(name)
    }
    return typeof asked === 'string' ? infoNow(sql, id, me.accountId) : notChanged(asked)
  }
  // `/kith/stop/` is where a page from before this answer still open presses it.
  const stop = accountId === undefined ? sub === 'stop' : sub === 'kith' && accountId === 'stop'
  if ((sub === 'kith' || stop) && rest.length === 0) {
    const seated =
      !isGm &&
      (await sql.first<{ n: number }>(
        'select 1 as n from table_seats where table_id = ? and account_id = ?',
        id,
        me.accountId
      )) !== null
    const here = { isGm, seated }
    // A room set up in the shared database alone opens first, so it knows who presses.
    if (stop)
      return handleStop(request, sql, me, row, rooms(id), here, kith, bot, waitUntil, () =>
        wake(sql, id, rooms)
      )
    const answer = await handleKith(request, sql, me, row, accountId, here, kith, rooms(id))
    // Never on Kith.town, which may only have been away when it was asked: asked again as its GM
    // looks, unless its first name may still be being typed.
    const naming = now - (row.name_taken_at ?? 0) < NAMING_MS
    const unasked = row.kith_campaign_id === null && row.kith_asked_id === null
    if (isGm && method === 'GET' && unasked && !naming) await after(linkUp(deps, id), waitUntil)
    return answer
  }
  if (sub === 'seats' && accountId !== undefined && method === 'DELETE') {
    if (!isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const asked = await askKith(deps, me, id, async copy => {
      const person = await personOn(sql, copy, decodeURIComponent(accountId))
      // Off here alone once it has ended (`LEAVE`), unless they are only waiting for an account.
      const ended = copy.state === 'ended' && person !== decodeURIComponent(accountId)
      return person === null || ended ? null : { change: 'remove', person }
    })
    if (typeof asked !== 'string') return notChanged(asked)
    // Nobody the copy has: this site's own seat, or one it no longer lists.
    if (asked === 'alone') {
      // Kept first, so a Kith seating at this moment (`KithSite.seat`) can't slip in between;
      // the table's invite still may bring them back.
      await noteOff(sql, { tableId: id, accountId }, now)
      await leaveSeat(sql, rooms, { tableId: id, accountId }, now)
    }
    return new Response(null, { status: 204, headers: noStore })
  }
  return null
}

async function list(sql: Sql, me: string): Promise<Response> {
  const rows = await sql.all<Row>(
    `${TABLE} where ${notAway('t')} and (t.owner_id = ? or exists (select 1 from table_seats s
       where s.table_id = t.id and s.account_id = ?)) order by t.name`,
    me,
    me
  )
  const away = await sql.all<{ campaign_id: string }>(
    `select t.campaign_id from live_tables t where t.owner_id = ? and not ${notAway('t')}`,
    me
  )
  const awaySeats = await sql.all<{ id: string }>(
    `select t.id from live_tables t join table_seats s on s.table_id = t.id
     where s.account_id = ? and not ${notAway('t')}`,
    me
  )
  return json({
    tables: rows.map(r => info(r, me)),
    away: away.map(r => r.campaign_id),
    awaySeats: awaySeats.map(r => r.id)
  })
}

/** Work that outlives the answer where the request can keep it alive. */
async function after(
  work: Promise<unknown>,
  waitUntil?: (work: Promise<unknown>) => void
): Promise<void> {
  if (waitUntil) waitUntil(work)
  else await work
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > 32 * 1024) return null
  try {
    const x = JSON.parse(text)
    return x !== null && typeof x === 'object' && !Array.isArray(x) ? x : null
  } catch {
    return null
  }
}

async function open(
  request: Request,
  deps: KithDeps,
  me: Identity,
  now: number,
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response> {
  const { sql, rooms } = deps
  const b = await body(request)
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
  if (row && (await isAway(sql, row.kith_campaign_id)))
    return json({ errorMessage: 'This campaign is hidden with its Kith.town campaign' }, 409)
  if (!row) {
    // Never saved to the account, so nothing has asked yet whether they may start one.
    const saved = await sql.first(
      'select 1 from campaigns where account_id = ? and id = ?',
      me.accountId,
      campaignId
    )
    const createdAt = b?.createdAt ?? now
    const refusal = saved === null && (await mayKeepNew({ ...deps, me, now }, createdAt))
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
      kith_campaign_id: null,
      kith_asked_id: null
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
  if (row.kith_campaign_id === null) await after(linkUp(deps, row.id), waitUntil)
  return json(info(row, me.accountId))
}

/** The table an invite is to: Kith.town's code for it, or this site's own. */
const invitedTo = (sql: Sql, invite: string): Promise<Row | null> =>
  sql.first<Row>(
    `${TABLE} where t.invite = ?1 or k.invite = ?1 order by k.invite is not ?1 limit 1`,
    invite
  )

/** What an invite is for, and whether whoever asks is in it already. */
async function invited(sql: Sql, invite: string, me: Identity | null): Promise<Response> {
  const row = INVITE.test(invite) ? await invitedTo(sql, invite) : null
  if (!row || (await isAway(sql, row.kith_campaign_id)))
    return json({ errorMessage: 'That invite is not valid any more' }, 404)
  const joined =
    me !== null &&
    (row.owner_id === me.accountId ||
      (await sql.first(
        'select 1 from table_seats where table_id = ? and account_id = ?',
        row.id,
        me.accountId
      )) !== null)
  return json({ name: row.name, gmName: row.gm_name, joined } satisfies Invited)
}

async function join(
  request: Request,
  deps: KithDeps,
  me: Identity,
  now: number
): Promise<Response> {
  const { sql, rooms } = deps
  const invite = (await body(request))?.invite
  if (typeof invite !== 'string' || !INVITE.test(invite))
    return json({ errorMessage: 'That invite is not valid' }, 404)
  const row = await invitedTo(sql, invite)
  if (!row || (await isAway(sql, row.kith_campaign_id)))
    return json({ errorMessage: 'That invite is not valid any more' }, 404)
  if (row.owner_id === me.accountId) return json(info(row, me.accountId))
  const seated = async () =>
    (await sql.first(
      'select 1 from table_seats where table_id = ? and account_id = ?',
      row.id,
      me.accountId
    )) !== null
  if (row.copied && (await seated())) return json(info(row, me.accountId))
  // This site's own old code is not one Kith knows: it takes our word for it.
  const asked = await askKith(deps, me, row.id, () => ({
    change: 'join',
    ...(invite === row.invite ? {} : { invite })
  }))
  if (typeof asked !== 'string') return notChanged(asked)
  if (asked === 'done') {
    // In it there all along, but not here (a new account, say): the copy is the one held already.
    if (!(await seated())) await settle(sql, rooms, row.id, now)
    return (await seated())
      ? infoNow(sql, row.id, me.accountId)
      : notChanged({ status: 503, message: CHANGE_REFUSALS.behind })
  }
  if (!(await seated())) {
    const count = await sql.first<{ n: number }>(
      'select count(*) as n from table_seats where table_id = ?',
      row.id
    )
    if ((count?.n ?? 0) >= MAX_SEATS)
      return json({ errorMessage: `A campaign seats ${MAX_SEATS} players at most` }, 409)
  }
  // Seated already too: a leaving on its way here from before this is not of this seat.
  await sql.run(
    `insert into table_seats (table_id, account_id, joined_at) values (?, ?, ?)
     on conflict (table_id, account_id) do update set joined_at = excluded.joined_at`,
    row.id,
    me.accountId,
    now
  )
  // Back by the GM's own link: neither a removal here nor their own leaving stands any more,
  // nor what Kith.town answered about an earlier seat.
  for (const gone of ['seat_removals', 'seat_leaves', 'kith_seat_asks'])
    await sql.run(`delete from ${gone} where table_id = ? and account_id = ?`, row.id, me.accountId)
  await rooms(row.id).seat({ accountId: me.accountId, name: nameOf(me) })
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
  await bringPending(sql, id, rooms)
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
  const t = await sql.first<{ owner_id: string; name: string; gm_name: string }>(
    'select owner_id, name, gm_name from live_tables where id = ?',
    id
  )
  if (!t) return
  const seats = await sql.all<{ account_id: string; name: string | null }>(
    `select s.account_id, a.name from table_seats s join accounts a on a.account_id = s.account_id
     where s.table_id = ? order by s.joined_at`,
    id
  )
  await rooms(id).ensure(
    { id, gm: { accountId: t.owner_id, name: t.gm_name }, name: t.name, fear: 0, countdowns: [] },
    seats.map(s => ({ accountId: s.account_id, name: s.name ?? 'Player' }))
  )
}

/**
 * Characters waiting for a seat (`table_seats.pending_character`, migration 0007):
 * each goes to the room from its owner's saved copy, notes left out as the
 * player's own browser sends it, and the wait is cleared. Only the seated
 * player's own character can be brought.
 */
export async function bringPending(sql: Sql, id: string, rooms: TableRooms): Promise<void> {
  const waiting = await sql.all<{ account_id: string; body: string | null }>(
    `select s.account_id, c.body from table_seats s
     left join characters c on c.account_id = s.account_id and c.id = s.pending_character
       and c.deleted_at is null
     where s.table_id = ? and s.pending_character is not null`,
    id
  )
  for (const w of waiting) {
    if (w.body) {
      const c = JSON.parse(w.body) as { play?: Record<string, unknown> }
      await rooms(id).assign(w.account_id, { ...c, play: { ...c.play, notes: '' } })
    }
    await sql.run(
      'update table_seats set pending_character = null where table_id = ? and account_id = ?',
      id,
      w.account_id
    )
  }
}

/** What an account's deletion takes from tables: the ones it runs close, its seats go. */
export async function forgetTables(sql: Sql, accountId: string, rooms: TableRooms): Promise<void> {
  const owned = await sql.all<{ id: string }>(
    'select id from live_tables where owner_id = ?',
    accountId
  )
  const seats = await sql.all<{ table_id: string }>(
    'select table_id from table_seats where account_id = ?',
    accountId
  )
  for (const t of owned) await rooms(t.id).close()
  for (const s of seats) await rooms(s.table_id).unseat(accountId)
}
