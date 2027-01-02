/**
 * The live tables this account runs or sits at (`/api/tables/`,
 * `src/server/tables.ts`), as one store for the campaign screens, and the
 * calls that open, join, leave, hand over and close them.
 */

import { useSyncExternalStore } from 'react'
import type { Campaign } from '../campaigns/campaign'
import { onLocalChange } from '../campaigns/store'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { isPlayed, pruneLast } from '../lib/lastOpened'
import { keepAway, keptAway } from './awayCampaigns'
import { forgetSections, keepSections } from './kithSection'
import type { Absence, Invited, RollPage, RollSaid, TableInfo } from './protocol'
import { dropTable } from './socket'

export type TablesState = {
  loaded: boolean
  /** The site has said which there are, since they signed in: what is not listed is not there. */
  read: boolean
  tables: TableInfo[]
  /** The GM's own campaigns hidden with their Kith.town campaign (`src/server/kithAway.ts`). */
  away: string[]
  /** Every campaign with a place for this account, hidden ones too, once the site has said; else null. */
  places: ReadonlySet<string> | null
  error: string | null
}

const API = '/api/tables/'

let state: TablesState = {
  loaded: false,
  read: false,
  tables: [],
  away: keptAway(),
  places: null,
  error: null
}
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
      set({ loaded: true, read: false, tables: [], places: null, error: null })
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
    pruneLast('campaign', last =>
      isPlayed(last) ? tables.some(t => t.id === last.id) : !away.includes(last.id)
    )
    // An answer from before it named the hidden ones can't tell left from hidden.
    const places = awaySeats ? new Set([...tables.map(t => t.id), ...awaySeats]) : null
    set({ loaded: true, read: true, tables, away, places, error: null })
  } catch (e) {
    set({ loaded: true, error: (e as Error).message })
  }
}

/**
 * The table of the GM's campaign `campaignId`, asked just now, before what Kith.town may have to
 * be asked for: as it was last while the site can't be reached. Rejects when it was never read.
 */
export async function tableNow(campaignId: string): Promise<TableInfo | undefined> {
  await refreshTables()
  if (!state.read) throw new Error(state.error ?? 'The campaign could not be reached')
  return state.tables.find(t => t.role === 'gm' && t.campaignId === campaignId)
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

/** Renames a campaign that Kith.town keeps, there first; its name now. Rejects when it did not happen. */
export async function renameTable(id: string, name: string): Promise<string> {
  const t = (await (
    await call(`${id}/name/`, { method: 'PUT', body: JSON.stringify({ name }) })
  ).json()) as TableInfo
  upsert(t)
  return t.name
}

/** The GM hands the campaign to the player `accountId`, and plays in it from then on. */
export async function handOverTable(id: string, accountId: string): Promise<void> {
  const t = (await (
    await call(`${id}/gm/`, { method: 'PUT', body: JSON.stringify({ accountId }) })
  ).json()) as TableInfo
  // Its socket was the GM's.
  dropTable(id)
  upsert(t)
}

/** The GM closes the table, or a player leaves it. */
export async function closeTable(id: string): Promise<void> {
  await call(`${id}/`, { method: 'DELETE' })
  forget(id)
}

/**
 * Its GM puts a campaign of this site's own on Kith.town: whether it is there now. False: Kith.town
 * has it ready, and links it once they sign in there.
 */
export async function linkTable(id: string): Promise<boolean> {
  const side = (await (await call(`${id}/kith/link/`, { method: 'POST' })).json()) as {
    campaignId: string | null
  }
  if (side.campaignId === null) return false
  await refreshTables()
  return true
}

/** The campaign's rolls made before the one with the id `before`. */
export async function readRolls(id: string, before: string): Promise<RollPage> {
  return (await (
    await call(`${id}/rolls/?before=${encodeURIComponent(before)}`)
  ).json()) as RollPage
}

const sheetOf = (id: string, account: string) => `${id}/sheets/${encodeURIComponent(account)}/`

/** Whether a player is out of the session being played, for their GM. */
export async function readAbsence(id: string, account: string): Promise<Absence> {
  return (await (await call(`${sheetOf(id, account)}out/`)).json()) as Absence
}

/** Their GM says a player is out today, or back. */
export async function markOut(id: string, account: string, out: boolean): Promise<Absence> {
  const init = { method: 'PUT', body: JSON.stringify({ out }) }
  return (await (await call(`${sheetOf(id, account)}out/`, init)).json()) as Absence
}

/** The GM's roll for a player who is out. Rejects with why, when the campaign won't have it. */
export async function rollFor(
  id: string,
  account: string,
  said: { id: string; roll: RollSaid }
): Promise<void> {
  const init = { method: 'POST', body: JSON.stringify(said) }
  await call(`${sheetOf(id, account)}roll/`, init)
}

function forget(id: string) {
  dropTable(id)
  pruneLast('campaign', last => last.id !== id)
  set({ tables: state.tables.filter(x => x.id !== id) })
}

/** `who`: a player's account, or the `person` of one who is still `waiting`. */
export async function removeSeat(id: string, who: string): Promise<void> {
  await call(`${id}/seats/${encodeURIComponent(who)}/`, { method: 'DELETE' })
}

/**
 * The link a GM shares: the join screen's own address, whose preview names the campaign
 * (`src/server/appPage.ts`). Older invites, `/join/<invite>/`, still lead there.
 */
export const inviteLink = (invite: string) => `${window.location.origin}/campaigns/join/${invite}/`
