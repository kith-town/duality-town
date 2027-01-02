/**
 * `/api/tables/<id>/sheets/<account>/`: a campaign's GM at the sheet of one of its players
 * (docs/adr/004-live-table.md). Only the character that player brought to this campaign, and only
 * by who runs it. Each edit is saved to the player's account by the kit's `handleGmEdit`, which
 * marks it a GM edit, and the room hears of it at once. `out/` and `roll/` under it are
 * `./absence.ts`'s.
 */
import type { KithBinding } from 'kithtown/client'
import { type GmEdit, handleGmEdit } from 'kithtown/saving/d1'
import { handleAbsence } from './absence'
import { type Identity, json, sameOrigin } from './auth/index'
import { CHARACTER_LIST } from './characters'
import type { SavedSql } from './db'
import { kithOf } from './kithTables'
import { TABLES_PATH, type TableRooms, wake } from './tables'

const SHEET = /^\/([a-z0-9]{8,40})\/sheets\/([^/]{1,80})(?:\/(out|roll))?$/

/** The player's notes, which a GM never sees. */
const HIDDEN = [['play', 'notes']] satisfies GmEdit<Identity>['hidden']

/** What a sheet changes outside its Builder. The rest (class, levels, traits, artwork) is the player's. */
const EDITABLE = new Set([
  ...['play', 'primary', 'secondary', 'carried', 'companion', 'patron', 'stances'],
  ...['cardChoices', 'picks', 'skinDeep', 'description', 'background', 'connections']
])

/** The first field of the sent edits that is not a GM's to change. */
async function notTheirs(body: Promise<unknown>): Promise<string | undefined> {
  const sent = (await body.catch(() => null)) as { ops?: unknown } | null
  for (const op of Array.isArray(sent?.ops) ? sent.ops : []) {
    const { patch, unset } = (op ?? {}) as { patch?: unknown; unset?: unknown }
    const fields = [...Object.keys(patch ?? {}), ...(Array.isArray(unset) ? unset.map(String) : [])]
    const field = fields.find(each => !EDITABLE.has(each))
    if (field !== undefined) return field
  }
  return undefined
}

/** The answer for one of those addresses, or `null` for any other. */
export async function handleGmSheet(
  request: Request,
  sql: SavedSql,
  who: (request: Request) => Promise<Identity | null>,
  rooms: TableRooms,
  now = Date.now(),
  kith?: KithBinding
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  const [, table, seat, about] = path.startsWith(TABLES_PATH)
    ? (SHEET.exec(path.slice(TABLES_PATH.length)) ?? [])
    : []
  if (table === undefined || seat === undefined) return null
  if (request.method !== 'GET' && !sameOrigin(request, url))
    return new Response('Forbidden', { status: 403 })
  const me = await who(request)
  if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
  const campaigns = kithOf({ sql, rooms, kith })
  const role = await campaigns.role(me, table)
  if (role === null) return json({ errorMessage: 'No such campaign' }, 404)
  if (role !== 'gm') return json({ errorMessage: 'Only the GM can edit a player’s sheet' }, 403)
  let player: string
  try {
    player = decodeURIComponent(seat)
  } catch {
    return json({ errorMessage: 'No such player' }, 404)
  }
  await wake(sql, table, rooms)
  const room = rooms(table)
  const id = (await room.characterOf(player)) as string | null
  if (id === null) return json({ errorMessage: 'They have no character here' }, 404)
  if (about) return handleAbsence(request, about, { campaigns, room, me, table, player })
  const field = request.method === 'POST' ? await notTheirs(request.clone().json()) : undefined
  if (field !== undefined) return json({ errorMessage: `A GM can’t change "${field}"` }, 400)
  const edit = { hidden: HIDDEN, gm: me.accountId, player: { accountId: player }, id }
  const answer = await handleGmEdit(request, sql.d1, CHARACTER_LIST, edit, now)
  if (answer === null) return json({ errorMessage: 'Not here' }, 405)
  if (request.method === 'POST' && answer.ok) {
    const { items } = (await answer.clone().json()) as { items: [GmEdited] }
    await room.gmEdited(player, items[0])
  }
  return answer
}

/** A character as a GM's edit left it, its player's notes out of it. */
export type GmEdited = { id: string; updatedAt: number; play: Record<string, unknown> }
