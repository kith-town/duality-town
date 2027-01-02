/**
 * A player who is out of the session being played, whom their GM rolls and rests for
 * (docs/adr/004-live-table.md). On Kith.town it is whoever said Out to that session; in a campaign
 * of its GM's own, whoever the GM marked "Out today" on their sheet.
 *
 *   - `GET /api/tables/<id>/sheets/<account>/out/` → an `Absence`.
 *   - `PUT` there `{ out }` → the GM's mark, refused for a campaign on Kith.town.
 *   - `POST /api/tables/<id>/sheets/<account>/roll/` `{ id, roll }` → the GM's roll for them.
 *
 * A rest is an edit of the sheet like any other (`./gmSheets.ts`), so only the page holds it back.
 */
import { CampaignRefusal, type KithCampaigns } from 'kithtown/kith/worker'
import { type Absence, rollSaid } from '../table/protocol'
import { type Identity, json } from './auth/index'
import { readObject } from './readObject'
import type { TableRoomStub } from './tables'

/** A GM at the sheet of a player of theirs, which `handleGmSheet` has checked. */
type AtSheet = {
  campaigns: KithCampaigns
  room: TableRoomStub
  me: Identity
  table: string
  player: string
}

async function absenceOf({ campaigns, room, me, table, player }: AtSheet): Promise<Absence> {
  const out = await campaigns.out(me, table)
  return out === null
    ? { out: (await room.outToday(player)) === true, byHand: true }
    : { out: out.includes(player), byHand: false }
}

export async function handleAbsence(
  request: Request,
  about: string,
  at: AtSheet
): Promise<Response> {
  try {
    const way = `${request.method} ${about}`
    if (way === 'GET out') return json(await absenceOf(at))
    if (way === 'PUT out') return await mark(request, at)
    if (way === 'POST roll') return await roll(request, at)
    return json({ errorMessage: 'Not here' }, 405)
  } catch (error) {
    if (error instanceof CampaignRefusal) return json({ errorMessage: error.message }, error.status)
    throw error
  }
}

async function mark(request: Request, at: AtSheet): Promise<Response> {
  const out = (await readObject(request, 1024))?.out
  if (typeof out !== 'boolean') return json({ errorMessage: 'Say whether they are out' }, 400)
  const { byHand } = await absenceOf(at)
  if (!byHand) return json({ errorMessage: 'Kith.town says who is out of this campaign' }, 409)
  await at.room.markOut(at.player, out)
  return json({ out, byHand } satisfies Absence)
}

async function roll(request: Request, at: AtSheet): Promise<Response> {
  const sent = await readObject(request, 8 * 1024)
  const said = rollSaid(sent?.roll)
  const id = sent?.id
  if (!said || typeof id !== 'string' || !id || id.length > 80)
    return json({ errorMessage: 'Not a roll' }, 400)
  if (!(await absenceOf(at)).out)
    return json({ errorMessage: 'They aren’t out, so their rolls are theirs to make' }, 409)
  const applied = await at.room.gmRolled(at.me.accountId, at.player, { id, roll: said })
  return applied === 'refused' ? json({ errorMessage: 'Not yours to roll' }, 403) : json({ id })
}
