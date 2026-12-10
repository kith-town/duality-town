/**
 * The live tables this account runs or sits at (`/api/tables/`,
 * `src/server/tables.ts`), as one store for the campaign screens, and the
 * calls that open, join, leave and close them.
 */
import { useSyncExternalStore } from 'react'
import type { Campaign } from '../campaigns/campaign'
import { onLocalChange } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { dropTable } from './socket'

export type TableInfo = {
  id: string
  name: string
  role: 'gm' | 'player'
  gmName: string
  campaignId?: string
  invite?: string
}

export type TablesState = { loaded: boolean; tables: TableInfo[]; error: string | null }

const API = '/api/tables/'

let state: TablesState = { loaded: false, tables: [], error: null }
const listeners = new Set<() => void>()
function set(next: Partial<TablesState>) {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

let started = false
let lastStatus = ''
function start() {
  if (started || typeof window === 'undefined') return
  started = true
  const onSession = () => {
    const status = sessionState().status
    if (status === lastStatus) return
    lastStatus = status
    if (status === 'signedIn') void refreshTables()
    else if (status === 'signedOut') set({ loaded: true, tables: [] })
  }
  subscribeSession(onSession)
  onSession()
  // A campaign deleted here closes its table, so nobody is left at a table with no GM.
  onLocalChange((change) => {
    if (change.kind !== 'delete') return
    const t = state.tables.find((x) => x.role === 'gm' && x.campaignId === change.id)
    if (t) void closeTable(t.id)
  })
}

function subscribe(listener: () => void) {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTables(): TablesState {
  return useSyncExternalStore(subscribe, () => state)
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: init.body ? { 'content-type': 'application/json' } : undefined,
  })
  if (!res.ok) {
    let message = `The table could not be reached (${res.status})`
    try {
      message = ((await res.json()) as { errorMessage?: string }).errorMessage ?? message
    } catch {
      // Not JSON: keep the status.
    }
    throw new Error(message)
  }
  return res
}

export async function refreshTables(): Promise<void> {
  try {
    const { tables } = (await (await call('')).json()) as { tables: TableInfo[] }
    set({ loaded: true, tables, error: null })
  } catch (e) {
    set({ loaded: true, error: (e as Error).message })
  }
}

function upsert(t: TableInfo) {
  set({ tables: [...state.tables.filter((x) => x.id !== t.id), t] })
}

/** Open (or open again) the campaign's table, starting from its Fear and countdowns. */
export async function openTable(c: Campaign): Promise<TableInfo> {
  const t = (await (
    await call('', {
      method: 'POST',
      body: JSON.stringify({
        campaignId: c.id,
        name: c.name,
        fear: c.fear,
        countdowns: c.countdowns,
      }),
    })
  ).json()) as TableInfo
  dropTable(t.id)
  upsert(t)
  return t
}

export async function joinTable(invite: string): Promise<TableInfo> {
  const t = (await (
    await call('join/', { method: 'POST', body: JSON.stringify({ invite }) })
  ).json()) as TableInfo
  dropTable(t.id)
  upsert(t)
  return t
}

export async function newInvite(id: string): Promise<void> {
  upsert((await (await call(`${id}/invite/`, { method: 'POST' })).json()) as TableInfo)
}

/** The GM closes the table, or a player leaves it. */
export async function closeTable(id: string): Promise<void> {
  await call(`${id}/`, { method: 'DELETE' })
  dropTable(id)
  set({ tables: state.tables.filter((x) => x.id !== id) })
}

export async function removeSeat(id: string, accountId: string): Promise<void> {
  await call(`${id}/seats/${accountId}/`, { method: 'DELETE' })
}

/**
 * The link a GM shares: a real path, so a chat app's preview can name the campaign
 * (`src/server/invitePage.ts`); it sends the browser on to `#/join/<invite>`.
 */
export const inviteLink = (invite: string) => `${window.location.origin}/join/${invite}/`

/**
 * The campaign's own link, for its GM and players to paste where they talk: a chat app previews it
 * with the campaign's name (`src/server/tablePage.ts`), and it opens the campaign for whoever is in
 * it. It lets nobody in: that is the invite's job.
 */
export const tableLink = (id: string) => `${window.location.origin}/t/${id}/`
