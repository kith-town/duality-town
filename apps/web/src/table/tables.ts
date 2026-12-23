/**
 * The live tables this account runs or sits at (`/api/tables/`,
 * `src/server/tables.ts`), as one store for the campaign screens, and the
 * calls that open, join, leave and close them.
 */
import { inActivityFrame } from 'kithtown/worker/activity/browser'
import { useSyncExternalStore } from 'react'
import type { Campaign } from '../campaigns/campaign'
import { onLocalChange } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { SITE_ORIGIN } from '../lib/site'
import { keepAway, keptAway } from './awayCampaigns'
import { forgetSections, keepSections } from './kithSection'
import { dropTable } from './socket'

export type TableInfo = {
  id: string
  name: string
  role: 'gm' | 'player'
  gmName: string
  campaignId?: string
  invite?: string
  /** A player's: its GM's campaign, whose address sends them on to their own page. */
  playing?: string
  /** The Kith table it is linked to (docs/adr/006-kith-managed-tables.md), when it is. */
  kithCampaignId?: string
}

export type TablesState = {
  loaded: boolean
  tables: TableInfo[]
  /** The GM's own campaigns hidden with their Kith.town campaign (`src/server/kithAway.ts`). */
  away: string[]
  /** Every campaign with a place for this account, hidden ones too, once the site has said; else null. */
  places: ReadonlySet<string> | null
  error: string | null
}

const API = '/api/tables/'

let state: TablesState = { loaded: false, tables: [], away: keptAway(), places: null, error: null }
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
    else if (status === 'signedOut') {
      forgetSections()
      // Hidden campaigns stay so: a session that lapsed leaves the browser its copies.
      set({ loaded: true, tables: [], places: null, error: null })
    }
  }
  subscribeSession(onSession)
  onSession()
  // A campaign deleted here closes its table, so nobody is left at a table with no GM.
  onLocalChange(change => {
    if (change.kind !== 'delete') return
    const t = state.tables.find(x => x.role === 'gm' && x.campaignId === change.id)
    // Refused or not sent: the campaign's own delete closes it, now or at the next sign-in.
    if (t) closeTable(t.id).catch(() => forget(t.id))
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

/** What the server said no to, as `message` says; anything else may work if tried again. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: init.body ? { 'content-type': 'application/json' } : undefined
  })
  if (!res.ok) {
    let message = `The campaign could not be reached (${res.status})`
    try {
      message = ((await res.json()) as { errorMessage?: string }).errorMessage ?? message
    } catch {
      // Not JSON: keep the status.
    }
    throw res.status < 500 && res.status !== 429
      ? new Refused(message, res.status)
      : new Error(message)
  }
  return res
}

export async function refreshTables(): Promise<void> {
  try {
    const {
      tables,
      away = [],
      awaySeats
    } = (await (await call('')).json()) as {
      tables: TableInfo[]
      away?: string[]
      awaySeats?: string[]
    }
    keepSections(tables, true)
    keepAway(away)
    // An answer from before it named the hidden ones can't tell left from hidden.
    const places = awaySeats ? new Set([...tables.map(t => t.id), ...awaySeats]) : null
    set({ loaded: true, tables, away, places, error: null })
  } catch (e) {
    set({ loaded: true, error: (e as Error).message })
  }
}

/** Whether this account has no place in campaign `id`, asked just now; false when the site couldn't say. */
export async function hasLeft(id: string): Promise<boolean> {
  await refreshTables()
  return state.error === null && state.places !== null && !state.places.has(id)
}

function upsert(t: TableInfo) {
  keepSections([t])
  set({
    tables: [...state.tables.filter(x => x.id !== t.id), t],
    places: state.places && new Set([...state.places, t.id])
  })
}

/** Open (or open again) the campaign's table, starting from its Fear and countdowns. */
export async function openTable(c: Campaign): Promise<TableInfo> {
  const t = (await (
    await call('', {
      method: 'POST',
      body: JSON.stringify({
        campaignId: c.id,
        name: c.name,
        createdAt: c.createdAt,
        fear: c.fear,
        countdowns: c.countdowns
      })
    })
  ).json()) as TableInfo
  dropTable(t.id)
  upsert(t)
  return t
}

/** An invite as its page shows it, before a seat is taken (`server/tables.ts`). */
export type Invited = { name: string; gmName: string; joined: boolean }

export async function readInvite(invite: string): Promise<Invited> {
  return (await (await call(`join/${encodeURIComponent(invite)}/`)).json()) as Invited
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
  forget(id)
}

function forget(id: string) {
  dropTable(id)
  set({ tables: state.tables.filter(x => x.id !== id) })
}

export async function removeSeat(id: string, accountId: string): Promise<void> {
  await call(`${id}/seats/${accountId}/`, { method: 'DELETE' })
}

/**
 * The link a GM shares: the join screen's own address, whose preview names the campaign
 * (`src/server/appPage.ts`). Older invites, `/join/<invite>/`, still lead there.
 */
export const inviteLink = (invite: string) => `${siteOrigin()}/campaigns/join/${invite}/`

/**
 * The site's own origin, for a link that leaves the page. In the Discord
 * Activity the page's origin is Discord's proxy, which opens nowhere else.
 */
function siteOrigin(): string {
  return inActivityFrame(window.location.hostname) ? SITE_ORIGIN : window.location.origin
}
