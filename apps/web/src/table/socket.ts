/**
 * A browser's socket to one live table's room (`src/server/table/`): one per
 * table, shared by every component that reads it, reopened with a growing
 * pause when the connection drops. A ping the room answers without waking keeps
 * it open, and shows when the line has died without closing.
 */

import { useEffect, useReducer, useSyncExternalStore } from 'react'
import { refreshSession } from '../lib/auth/session'
import {
  CLOSED,
  type ClientMessage,
  PING,
  PONG,
  type ServerMessage,
  TABLE_PROTOCOL,
  type TableSnapshot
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
/** A ping unanswered this long means the line is dead. */
const PONG_MS = 8_000
const MAX_WAIT_MS = 30_000

class Connection {
  state: TableState = { status: 'connecting', table: null }
  private ws: WebSocket | null = null
  private listeners = new Set<() => void>()
  private users = 0
  private wait = 1000
  private timer: ReturnType<typeof setTimeout> | null = null
  private ping: ReturnType<typeof setInterval> | null = null
  private pong: ReturnType<typeof setTimeout> | null = null
  /** Asks the Worker whether this account is still at the table. */
  constructor(
    private readonly id: string,
    private readonly seated: (id: string) => Promise<boolean | null>
  ) {}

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
    if (this.users === 1) {
      window.addEventListener('online', this.back)
      document.addEventListener('visibilitychange', this.back)
      this.open()
    }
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
    let opened = false
    ws.onopen = () => {
      opened = true
      this.wait = 1000
      this.ping = setInterval(this.check, PING_MS)
    }
    ws.onmessage = e => {
      // Whatever arrives, the line is alive.
      if (this.ws === ws) this.heard()
      if (e.data === PONG || typeof e.data !== 'string') return
      let m: ServerMessage
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (m.type === 'table') this.set({ status: 'live', table: m })
    }
    ws.onclose = e => {
      if (this.ws !== ws) return
      this.dropped()
      if (e.code === CLOSED.tableClosed || e.code === CLOSED.removed)
        return this.set({ status: 'ended' })
      this.retry()
      // A browser is not told why a socket would not open: a refusal or a fault. The Worker is asked.
      if (!opened) void this.askSeated()
    }
  }

  /** Pings the room; no answer in time and the socket is given up and opened again. */
  private check = () => {
    const ws = this.ws
    if (ws?.readyState !== WebSocket.OPEN || this.pong) return
    ws.send(PING)
    this.pong = setTimeout(() => {
      this.pong = null
      if (this.ws !== ws) return
      this.dropped()
      ws.close()
      this.wait = 1000
      this.set({ status: 'connecting' })
      this.open()
    }, PONG_MS)
  }

  private heard() {
    if (this.pong) clearTimeout(this.pong)
    this.pong = null
  }

  /** The current socket is gone: its timers with it. */
  private dropped() {
    if (this.ping) clearInterval(this.ping)
    this.ping = null
    this.heard()
    this.ws = null
  }

  /** The network or the page came back: open now rather than after the pause, or test the line. */
  private back = () => {
    if (document.visibilityState === 'hidden') return
    if (this.ws) return this.check()
    if (!this.timer) return
    clearTimeout(this.timer)
    this.timer = null
    this.wait = 1000
    this.open()
  }

  private async askSeated() {
    if ((await this.seated(this.id)) !== false || this.state.status !== 'connecting') return
    this.shut()
    this.set({ status: this.state.table ? 'ended' : 'refused' })
  }

  private retry() {
    this.set({ status: 'connecting' })
    if (this.users === 0) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.open()
    }, this.wait)
    this.wait = Math.min(MAX_WAIT_MS, this.wait * 2)
  }

  private shut() {
    window.removeEventListener('online', this.back)
    document.removeEventListener('visibilitychange', this.back)
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const ws = this.ws
    this.dropped()
    ws?.close(1000)
  }
}

/** Whether the signed-in account is still at table `id`; null when the Worker did not say. */
async function isSeated(id: string): Promise<boolean | null> {
  try {
    const res = await fetch('/api/tables/', { credentials: 'same-origin', cache: 'no-store' })
    // Signed out says nothing about the seat: it is still there at the next sign-in, which the page now asks for.
    if (res.status === 401) void refreshSession()
    if (!res.ok) return null
    const { tables } = (await res.json()) as { tables: { id: string }[] }
    return tables.some(t => t.id === id)
  } catch {
    return null
  }
}

const connections = new Map<string, Connection>()
function connection(id: string): Connection {
  let c = connections.get(id)
  if (!c) {
    c = new Connection(id, isSeated)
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
    const offs = held.flatMap(c => [c.subscribe(bump), c.use()])
    return () => {
      for (const off of offs) off()
    }
  }, [key])
  return ids.map(id => ({ id, state: connection(id).state }))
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
