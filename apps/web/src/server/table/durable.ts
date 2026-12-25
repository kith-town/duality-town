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
import { CLOSED, type RollSaid, readClientMessage, TABLE_PROTOCOL } from '../../table/protocol'
import { d1Sql } from '../db'
import type { Env } from '../env'
import { type Played, tellCharacter } from '../kithCharacter'
import type { Kept, Person, TableRoomApi } from './api'
import { type MomentsEnv, postMoments, postRoll } from './moments'
import type { StopHeard, StopRaised, StopTurn } from './pause'
import { TableLogic } from './room'

type Socket = WebSocket

export class TableRoom extends DurableObject implements TableRoomApi {
  private logic: TableLogic
  private readonly hub: RoomHub<Socket>

  private readonly bindings: MomentsEnv & Pick<Env, 'KITH'>
  private readonly telling = new Map<string, Promise<boolean>>()

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never)
    this.bindings = env as MomentsEnv & Pick<Env, 'KITH'>
    this.hub = new RoomHub(ctx)
    this.logic = new TableLogic(storageSql(ctx.storage))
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
   * opens from it, its players seated, unless it is open already.
   */
  ensure(init: Parameters<TableLogic['open']>[0], players: Person[]): void {
    if (this.logic.isOpen()) return
    this.logic.open(init)
    for (const p of players) this.logic.seat(p, Date.now())
    this.broadcast()
  }

  /** Kith.town's new name for the campaign (`../kithName.ts`). */
  rename(name: string): void {
    if (this.logic.rename(name)) this.broadcast()
  }

  /** The campaign as Kith.town keeps it (`../kithCopy.ts`); whoever is no longer who they were is sent off. */
  keep(campaign: Kept): void {
    const done = this.logic.keep(campaign, Date.now())
    if (done === null) return
    for (const accountId of done.left) this.hub.close(CLOSED.removed, 'Removed', accountId)
    this.broadcast()
    // Everybody at the first copy may have sat here all along.
    if (!done.first) this.post(done.arrived.map(p => `${p.name} sat down at the table`))
  }

  letGo(): void {
    this.logic.letGo()
  }

  assign(accountId: string, character: unknown): void {
    const played = this.logic.playedBy(accountId)
    if (!this.logic.assign(accountId, character)) return
    this.broadcast()
    this.tellPlayed(accountId, played)
  }

  /** The character they play now, on their Kith.town seat; whether it shows there. */
  tellKith(accountId: string): Promise<boolean> {
    // One at a time, each saying what is played by its turn: the last one said is the last there.
    const said = (this.telling.get(accountId) ?? Promise.resolve(false)).then(async () => {
      const tableId = this.logic.tableId()
      const { KITH, SHARED } = this.bindings
      if (tableId === null || !SHARED) return false
      const seat = { tableId, accountId }
      const played = this.logic.playedBy(accountId)
      return tellCharacter(KITH, d1Sql(SHARED), seat, played).catch(error => {
        console.warn('[tables] a character was not told to Kith.town', error)
        return false
      })
    })
    this.telling.set(accountId, said)
    void said.then(() => {
      if (this.telling.get(accountId) === said) this.telling.delete(accountId)
    })
    return said
  }

  /** Told only what Kith.town shows of it: not every mark on the sheet. */
  private tellPlayed(accountId: string, before: Played | null): void {
    if (JSON.stringify(before) === JSON.stringify(this.logic.playedBy(accountId))) return
    this.ctx.waitUntil(this.tellKith(accountId))
  }

  addFear(change: number): void {
    if (this.logic.addFear(change)) this.broadcast()
  }

  dump(): RoomDump {
    return this.logic.dump()
  }

  characterOf(accountId: string): string | null {
    return this.logic.characterOf(accountId)
  }

  /** What each of these players plays, or null while the table isn't open (`../kithPlayed.ts`). */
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
    const played = message.type === 'character' ? this.logic.playedBy(account) : null
    const applied = this.logic.apply(account, message)
    if (applied === 'refused') {
      sendQuietly(ws, JSON.stringify({ type: 'refused', reason: 'Not yours to change' }))
      return
    }
    // The table stands as it was: only this socket needs to hear it.
    if (applied === 'ignored') {
      const table = this.logic.snapshot(account, this.hub.online())
      if (table) sendQuietly(ws, JSON.stringify(table))
      return
    }
    this.broadcast()
    this.post(moments)
    if (message.type === 'roll') this.postRoll(message.roll)
    if (message.type === 'character') this.tellPlayed(account, played)
  }

  /** Moments to the campaign's bound channel, after the table has them; never holds the room up. */
  private post(lines: string[]): void {
    const tableId = this.logic.tableId()
    if (lines.length === 0 || tableId === null || !this.bindings.SHARED) return
    this.ctx.waitUntil(postMoments(d1Sql(this.bindings.SHARED), this.bindings.BOT, tableId, lines))
  }

  /** The last roll on its way to Discord: a table's rolls post one at a time, in the order made. */
  private rolling: Promise<void> = Promise.resolve()

  /** A player's roll to the campaign's rolls channel, after the table has it. */
  private postRoll(roll: RollSaid): void {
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
    const online = this.hub.online(gone)
    this.hub.snapshotEach(account => this.logic.snapshot(account, online), gone)
  }
}
