/**
 * The live table's Durable Object (docs/adr/004-live-table.md): one SQLite
 * room per table, named by the table's id, holding the sockets of the GM and
 * the players with WebSocket hibernation, so an idle table costs nothing.
 * The rules are `TableLogic` (`./room.ts`); this is the wiring.
 *
 * Only the site Worker reaches a room (`src/worker.ts`, `src/server/tables.ts`):
 * it checks who is asking against the shared database and hands the room the
 * account through the kit's `toRoom` (`kithtown/kith/worker/rooms`), which always
 * overwrites what the browser sent.
 */

import { DurableObject } from 'cloudflare:workers'
import type { StopHeard } from 'kithtown/kith/worker'
import {
  acceptSocket,
  closeQuietly,
  PING,
  PONG,
  type RoomDump,
  RoomHub,
  sendQuietly,
  storageSql
} from 'kithtown/kith/worker/rooms'
import { reportError } from 'kithtown/worker/errors'
import {
  CLOSED,
  type RollPage,
  type RollSaid,
  readClientMessage,
  TABLE_PROTOCOL
} from '../../table/protocol'
import { d1Sql } from '../db'
import type { Env } from '../env'
import type { GmEdited } from '../gmSheets'
import type { Played } from '../kithCharacter'
import { kithOf } from '../kithTables'
import type { Kept, Person, TableRoomApi } from './api'
import { type MomentsEnv, postMoments, postRoll, type RollToPost } from './moments'
import type { StopRaised, StopTurn } from './pause'
import { type Applied, TableLogic } from './room'
import { tableRooms } from './rooms'
import { QUIET_MS, Sittings, SOON_MS } from './sitting'

type Socket = WebSocket

export class TableRoom extends DurableObject implements TableRoomApi {
  private logic: TableLogic
  private readonly hub: RoomHub<Socket>
  private readonly sittings: Sittings

  private readonly bindings: MomentsEnv & Pick<Env, 'KITH'>

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never)
    this.bindings = env as MomentsEnv & Pick<Env, 'KITH'>
    this.hub = new RoomHub(ctx)
    this.logic = new TableLogic(storageSql(ctx.storage))
    this.sittings = new Sittings(storageSql(ctx.storage))
    // A keep-alive the room answers without waking from hibernation.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
  }

  open(init: Parameters<TableLogic['open']>[0]): void {
    this.logic.open(init)
    this.broadcast()
  }

  seat(player: Person): void {
    const arriving = this.logic.isOpen() && this.logic.roleOf(player.accountId) === null
    this.logic.seat(player, Date.now())
    this.broadcast()
    if (arriving) this.post([`${player.name} sat down at the table`])
  }

  /**
   * A table set up in the shared database alone (a one-time fix): the room
   * opens from it, its players seated. One open already is left as it is, unless
   * it missed that somebody else runs the campaign now.
   */
  ensure(init: Parameters<TableLogic['open']>[0], players: Person[]): void {
    const left = this.logic.ensure(init, players, Date.now())
    if (left === null) return
    for (const accountId of left) this.hub.close(CLOSED.removed, 'Removed', accountId)
    this.broadcast()
  }

  /** Kith.town's new name for the campaign (`../kithName.ts`). */
  rename(name: string): void {
    if (this.logic.rename(name)) this.broadcast()
  }

  /** The campaign as Kith.town keeps it (`../kithTables.ts`); whoever is no longer who they were is sent off. */
  keep(campaign: Kept): void {
    const done = this.logic.keep(campaign, Date.now())
    if (done === null) return
    for (const accountId of done.left) this.hub.close(CLOSED.removed, 'Removed', accountId)
    this.broadcast()
    // Everybody at the first copy may have sat here all along.
    if (!done.first) this.post(done.arrived.map(p => `${p.name} sat down at the table`))
    // Linked just now: Kith.town has yet to hear of a session before it.
    else if (this.sittings.all().length > 0) this.lookAt(Date.now() + SOON_MS)
  }

  letGo(): void {
    this.logic.letGo()
  }

  assign(accountId: string, character: unknown): void {
    if (this.logic.assign(accountId, character)) this.broadcast()
  }

  /** A character deleted from its player's account (`../tables.ts`): every open screen loses it, and the seat stays. */
  dropCharacter(accountId: string, characterId: string): void {
    if (this.logic.dropCharacter(accountId, characterId)) this.broadcast()
  }

  /** The GM edited a player's sheet (`../gmSheets.ts`): every open screen has it, the player's too. */
  gmEdited(accountId: string, character: GmEdited): void {
    const plays = this.sittings.marks(accountId, character)
    if (!this.logic.gmEdited(accountId, character)) return
    if (plays) this.sittings.played(null, Date.now())
    this.broadcast()
  }

  /** Older rolls than the snapshot has (`../tables.ts`). */
  rollPage(before?: string): RollPage {
    return this.logic.rollPage(before)
  }

  /** The GM's roll for a player who is out (`../absence.ts`), shown and posted as the player's own is. */
  gmRolled(gm: string, seat: string, m: { id: string; roll: RollSaid }): Applied {
    const applied = this.logic.gmRolled(gm, seat, m, Date.now())
    if (applied === 'changed') {
      this.sittings.played(gm, Date.now())
      this.broadcast()
      this.postRoll({ roll: m.roll, byGm: true })
    }
    return applied
  }

  markOut(accountId: string, out: boolean): void {
    this.logic.markOut(accountId, out, Date.now())
  }

  outToday(accountId: string): boolean {
    return this.logic.outToday(accountId, Date.now())
  }

  /** An account deleted here (`../tableClose.ts`). */
  forgetRolls(accountId: string): void {
    this.sittings.forget(accountId)
    if (this.logic.forgetRolls(accountId)) this.broadcast()
  }

  addFear(change: number): void {
    if (!this.logic.addFear(change)) return
    this.sittings.played(null, Date.now())
    this.broadcast()
  }

  dump(): RoomDump {
    return this.logic.dump()
  }

  characterOf(accountId: string): string | null {
    return this.logic.characterOf(accountId)
  }

  /** What each of these players plays, or null while the table isn't open (`../kithTables.ts`). */
  played(accountIds: string[]): (Played | null)[] | null {
    return this.logic.isOpen() ? accountIds.map(one => this.logic.playedBy(one)) : null
  }

  unseat(accountId: string): void {
    this.logic.unseat(accountId)
    this.hub.close(CLOSED.removed, 'Removed', accountId)
    this.broadcast()
  }

  /** The stop sign pressed (`../stop.ts`): every open screen shows it at once. */
  stop(player: Person): StopRaised {
    const raised = this.logic.stop(player, crypto.randomUUID(), Date.now())
    if (raised) this.broadcast()
    return raised
  }

  stopTaken(id: string, kithId: string): void {
    this.logic.stopTaken(id, kithId)
  }

  stopTurn(at: number): StopTurn {
    return this.logic.stopTurn(at, Date.now())
  }

  stopPosted(at: number, how: 'sent' | 'unsure' | 'no'): void {
    this.logic.stopPosted(at, how)
  }

  stopTold(at: number, how: 'sent' | 'unsure'): void {
    this.logic.stopTold(at, how)
  }

  liftStop(accountId: string, at: number): readonly string[] | null {
    const lifted = this.logic.liftStop(accountId, at)
    if (lifted) this.broadcast()
    return lifted
  }

  /** The stop sign as Kith.town has it now (`KithSite.stopped`). */
  hearStop(told: StopHeard): string[] {
    const lifted = this.logic.hearStop(told, Date.now())
    this.broadcast()
    return lifted
  }

  /** The GM closed the table: every socket is told, and the room keeps nothing. */
  async close(): Promise<void> {
    this.hub.close(CLOSED.tableClosed, 'Closed')
    await this.ctx.storage.deleteAll()
    this.logic = new TableLogic(storageSql(this.ctx.storage))
  }

  /** Its Kith.town campaign is hidden (`../kithAway.ts`): every socket is told, and the room keeps all it has. */
  sendAway(): void {
    this.hub.close(CLOSED.tableClosed, 'Hidden')
  }

  /** A socket the Worker let through, for the account `toRoom` names (`../tables.ts`). */
  override async fetch(request: Request): Promise<Response> {
    const res = acceptSocket(this.ctx, request, {
      protocol: TABLE_PROTOCOL,
      mayEnter: account => this.logic.isOpen() && this.logic.roleOf(account) !== null,
      pair: () => {
        const pair = new WebSocketPair()
        return [pair[0], pair[1]]
      }
    })
    if (res.status === 101) this.broadcast()
    return res
  }

  override webSocketMessage(ws: Socket, raw: string | ArrayBuffer): void {
    const account = this.hub.memberOf(ws)
    const message = readClientMessage(raw)
    if (!account || message === null) {
      sendQuietly(ws, JSON.stringify({ type: 'refused', reason: 'Not understood' }))
      return
    }
    const moments = this.logic.takeMoments(account, message)
    const plays = this.sittings.isPlay(account, message)
    const applied = this.logic.apply(account, message)
    if (applied === 'refused') {
      sendQuietly(ws, JSON.stringify({ type: 'refused', reason: 'Not yours to change' }))
      return
    }
    // The table stands as it was: only this socket needs to hear it.
    if (applied === 'ignored') {
      const table = this.logic.snapshot(account)
      if (table) sendQuietly(ws, JSON.stringify(table))
      return
    }
    this.broadcast()
    if (message.type === 'session') {
      this.sittings.start(account, Date.now())
      this.lookAt(Date.now() + QUIET_MS)
    } else if (plays) this.sittings.played(account, Date.now())
    this.post(moments)
    if (message.type === 'roll') this.postRoll({ roll: message.roll })
  }

  /** A session may be over: Kith.town is told of it (`./sitting.ts`). One that fails is run again by itself. */
  override async alarm(): Promise<void> {
    const { SHARED, KITH } = this.bindings
    const id = this.logic.tableId()
    if (id === null || !SHARED) return
    try {
      const kith = kithOf({ sql: d1Sql(SHARED), rooms: tableRooms, kith: KITH })
      const again = await this.sittings.tell(play => kith.played(id, play), Date.now())
      if (again !== null) this.lookAt(again)
    } catch (error) {
      reportError('table: telling Kith.town of a session failed', { error: String(error) })
      throw error
    }
  }

  /** The room's one alarm: an earlier one comes back to this by itself. */
  private lookAt(at: number): void {
    const set = async () => {
      const due = await this.ctx.storage.getAlarm()
      if (due === null || due > at) await this.ctx.storage.setAlarm(at)
    }
    this.ctx.waitUntil(set())
  }

  /** Moments to the campaign's bound channel, after the table has them; never holds the room up. */
  private post(lines: string[]): void {
    const tableId = this.logic.tableId()
    if (lines.length === 0 || tableId === null || !this.bindings.SHARED) return
    this.ctx.waitUntil(postMoments(d1Sql(this.bindings.SHARED), this.bindings.BOT, tableId, lines))
  }

  /** The last roll on its way to Discord: a table's rolls post one at a time, in the order made. */
  private rolling: Promise<void> = Promise.resolve()

  /** A roll to the campaign's rolls channel, after the table has it. */
  private postRoll(roll: RollToPost): void {
    const tableId = this.logic.tableId()
    const { SHARED, BOT } = this.bindings
    if (tableId === null || !SHARED) return
    this.rolling = this.rolling.then(() => postRoll(d1Sql(SHARED), BOT, tableId, roll))
    this.ctx.waitUntil(this.rolling)
  }

  override webSocketClose(ws: Socket, code: number): void {
    closeQuietly(ws, code === 1005 || code === 1006 ? 1000 : code, 'Bye')
    this.broadcast(ws)
  }

  override webSocketError(ws: Socket): void {
    this.broadcast(ws)
  }

  /** Every open socket hears the table as its own account sees it. */
  private broadcast(gone?: Socket): void {
    this.hub.snapshotEach(account => this.logic.snapshot(account), gone)
  }
}
