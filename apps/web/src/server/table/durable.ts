/**
 * The live table's Durable Object (docs/adr/004-live-table.md): one SQLite
 * room per table, named by the table's id, holding the sockets of the GM and
 * the players with WebSocket hibernation, so an idle table costs nothing.
 * The rules are `TableLogic` (`./room.ts`); this is the wiring.
 *
 * Only the site Worker reaches a room (`src/worker.ts`, `src/server/tables.ts`):
 * it checks who is asking against the shared database and hands the room the
 * account in `ACCOUNT_HEADER`, which it always overwrites.
 */
import { DurableObject } from 'cloudflare:workers'
import {
  CLOSED,
  PING,
  PONG,
  readClientMessage,
  TABLE_PROTOCOL,
  type TableSnapshot,
} from '../../table/protocol'
import { ACCOUNT_HEADER, type Person, type RoomSql, TableLogic, type TableRoomApi } from './room'

export { ACCOUNT_HEADER }

type Socket = WebSocket

function storageSql(storage: DurableObjectStorage): RoomSql {
  return {
    exec: <Row>(query: string, ...bindings: (string | number | null)[]) =>
      storage.sql.exec(query, ...bindings).toArray() as Row[],
  }
}

export class TableRoom extends DurableObject implements TableRoomApi {
  private logic: TableLogic

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never)
    this.logic = new TableLogic(storageSql(ctx.storage))
    // A keep-alive the room answers without waking from hibernation.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
  }

  open(init: Parameters<TableLogic['open']>[0]): void {
    this.logic.open(init)
    this.broadcast()
  }

  seat(player: Person): void {
    this.logic.seat(player, Date.now())
    this.broadcast()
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

  assign(accountId: string, character: unknown): void {
    if (this.logic.assign(accountId, character)) this.broadcast()
  }

  characterOf(accountId: string): string | null {
    return this.logic.characterOf(accountId)
  }

  unseat(accountId: string): void {
    this.logic.unseat(accountId)
    for (const ws of this.ctx.getWebSockets(accountId)) quietClose(ws, CLOSED.removed, 'Removed')
    this.broadcast()
  }

  /** The GM closed the table: every socket is told, and the room keeps nothing. */
  async close(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) quietClose(ws, CLOSED.tableClosed, 'Closed')
    await this.ctx.storage.deleteAll()
    this.logic = new TableLogic(storageSql(this.ctx.storage))
  }

  /** A socket the Worker let through, for the account it names. */
  override async fetch(request: Request): Promise<Response> {
    const account = request.headers.get(ACCOUNT_HEADER)
    if (request.headers.get('upgrade') !== 'websocket' || !account)
      return new Response(null, { status: 426 })
    const asked = (request.headers.get('sec-websocket-protocol') ?? '')
      .split(',')
      .map((s) => s.trim())
    if (!asked.includes(TABLE_PROTOCOL)) return new Response(null, { status: 400 })
    if (!this.logic.isOpen() || this.logic.roleOf(account) === null)
      return new Response(null, { status: 403 })

    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]
    this.ctx.acceptWebSocket(server, [account])
    this.broadcast()
    return new Response(null, {
      status: 101,
      headers: { 'sec-websocket-protocol': TABLE_PROTOCOL },
      webSocket: client,
    })
  }

  override webSocketMessage(ws: Socket, raw: string | ArrayBuffer): void {
    const [account] = this.ctx.getTags(ws)
    const message = readClientMessage(raw)
    if (!account || message === null) {
      send(ws, JSON.stringify({ type: 'refused', reason: 'Not understood' }))
      return
    }
    if (this.logic.apply(account, message) === 'refused') {
      send(ws, JSON.stringify({ type: 'refused', reason: 'Not yours to change' }))
      return
    }
    this.broadcast()
  }

  override webSocketClose(ws: Socket, code: number): void {
    quietClose(ws, code === 1005 || code === 1006 ? 1000 : code, 'Bye')
    this.broadcast(ws)
  }

  override webSocketError(ws: Socket): void {
    this.broadcast(ws)
  }

  /** Every open socket hears the table as its own account sees it. */
  private broadcast(gone?: Socket): void {
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== gone && ws.readyState === 1)
    const online = new Set(
      sockets.map((ws) => this.ctx.getTags(ws)[0]).filter((a): a is string => !!a),
    )
    const text = new Map<string, string | null>()
    for (const ws of sockets) {
      const [account] = this.ctx.getTags(ws)
      if (!account) continue
      if (!text.has(account)) {
        const snap: TableSnapshot | null = this.logic.snapshot(account, online)
        text.set(account, snap === null ? null : JSON.stringify(snap))
      }
      const t = text.get(account)
      if (t === null || t === undefined) quietClose(ws, CLOSED.removed, 'Removed')
      else send(ws, t)
    }
  }
}

function send(ws: Socket, text: string): void {
  try {
    ws.send(text)
  } catch {
    // Closing as we sent; its close handler does the rest.
  }
}

function quietClose(ws: Socket, code: number, reason: string): void {
  try {
    ws.close(code, reason)
  } catch {
    // Already closing.
  }
}
