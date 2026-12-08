/**
 * A browser's socket to one live table's room (`src/server/table/`): one per
 * table, shared by every component that reads it, reopened with a growing
 * pause when the connection drops, and kept open with a ping the room
 * answers without waking.
 */
import { useEffect, useReducer, useSyncExternalStore } from 'react'
import {
  CLOSED,
  type ClientMessage,
  PING,
  PONG,
  type ServerMessage,
  TABLE_PROTOCOL,
  type TableSnapshot,
} from './protocol'

export type TableStatus =
  /** Opening, or reopening after a drop. */
  | 'connecting'
  | 'live'
  /** The GM closed the table, or this player was removed: nothing to reopen. */
  | 'ended'
  /** The room would not take this account (not seated, or signed out). */
  | 'refused'

export type TableState = { status: TableStatus; table: TableSnapshot | null }

const PING_MS = 25_000
const MAX_WAIT_MS = 30_000

class Connection {
  state: TableState = { status: 'connecting', table: null }
  private ws: WebSocket | null = null
  private listeners = new Set<() => void>()
  private users = 0
  private wait = 1000
  private timer: ReturnType<typeof setTimeout> | null = null
  private ping: ReturnType<typeof setInterval> | null = null
  private opened = false

  constructor(private readonly id: string) {}

  private set(next: Partial<TableState>) {
    this.state = { ...this.state, ...next }
    for (const l of this.listeners) l()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  use() {
    this.users++
    if (this.users === 1) this.open()
    return () => {
      this.users--
      if (this.users === 0) this.shut()
    }
  }

  send(message: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(message))
    return true
  }

  private open() {
    if (this.state.status === 'ended' || this.state.status === 'refused') return
    const url = new URL(`/api/tables/${this.id}/socket/`, window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(url, TABLE_PROTOCOL)
    this.ws = ws
    this.opened = false
    ws.onopen = () => {
      this.opened = true
      this.wait = 1000
      this.ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(PING), PING_MS)
    }
    ws.onmessage = (e) => {
      if (e.data === PONG || typeof e.data !== 'string') return
      let m: ServerMessage
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (m.type === 'table') this.set({ status: 'live', table: m })
    }
    ws.onclose = (e) => {
      if (this.ping) clearInterval(this.ping)
      this.ping = null
      if (this.ws !== ws) return
      this.ws = null
      if (e.code === CLOSED.tableClosed || e.code === CLOSED.removed)
        return this.set({ status: 'ended' })
      // Never opened: the Worker refused the upgrade (signed out, not seated), or the network is down.
      if (!this.opened && !navigator.onLine) return this.retry()
      if (!this.opened && this.state.table === null && this.wait >= 8000)
        return this.set({ status: 'refused' })
      this.retry()
    }
  }

  private retry() {
    this.set({ status: 'connecting' })
    if (this.users === 0) return
    this.timer = setTimeout(() => this.open(), this.wait)
    this.wait = Math.min(MAX_WAIT_MS, this.wait * 2)
  }

  private shut() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const ws = this.ws
    this.ws = null
    ws?.close(1000)
  }
}

const connections = new Map<string, Connection>()
function connection(id: string): Connection {
  let c = connections.get(id)
  if (!c) {
    c = new Connection(id)
    connections.set(id, c)
  }
  return c
}

const IDLE: TableState = { status: 'connecting', table: null }

/** The live table `id` (null: none), opened while a component holds it. */
export function useTable(id: string | null): TableState {
  const c = id ? connection(id) : null
  useEffect(() => c?.use(), [c])
  return useSyncExternalStore(c ? c.subscribe : noop, () => (c ? c.state : IDLE))
}

/**
 * Several live tables at once, opened while a component holds them: the
 * Builder's sheet watches every campaign its player sits at, to find the one
 * its character is assigned to and read the party there.
 */
export function useTablesLive(ids: string[]): { id: string; state: TableState }[] {
  const key = ids.join(',')
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const held = key ? key.split(',').map(connection) : []
    const offs = held.flatMap((c) => [c.subscribe(bump), c.use()])
    return () => {
      for (const off of offs) off()
    }
  }, [key])
  return ids.map((id) => ({ id, state: connection(id).state }))
}

/** Send to table `id`'s room; false when its socket is not open. */
export function sendTo(id: string, message: ClientMessage): boolean {
  return connections.get(id)?.send(message) ?? false
}

/** Forget a table's connection, so a later visit starts afresh (after closing or leaving). */
export function dropTable(id: string): void {
  connections.delete(id)
}

const noop = () => () => {}
