/**
 * Keeps a signed-in GM's campaigns in their account (`/api/campaigns`,
 * `src/server/campaigns.ts`) as well as in this browser.
 *
 * The browser's copy stays the one the campaign screens read and write, so nothing
 * waits on the network and the screens work signed out and offline. On
 * sign-in the two lists are merged by `updatedAt`, newest edit winning per
 * campaign; after that every local save is sent, a moment after the last
 * keystroke.
 */
import { useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import type { Campaign } from './campaign'
import { allCampaigns, type LocalChange, onLocalChange, replaceCampaigns } from './store'

const API = '/api/campaigns/'
/** Ids deleted on this device that the account has not been told about yet. */
const DELETED_KEY = 'duality.campaigns.deleted'
const SEND_AFTER_MS = 800

export type SyncStatus =
  /** Signed out: this browser only. */
  | 'local'
  | 'syncing'
  | 'saved'
  /** Signed in, but the last send did not arrive; it is retried on the next change. */
  | 'failed'

let status: SyncStatus = 'local'
const listeners = new Set<() => void>()
function setStatus(next: SyncStatus) {
  if (status === next) return
  status = next
  for (const l of listeners) l()
}

function pendingDeletes(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function setPendingDeletes(ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(DELETED_KEY, JSON.stringify(ids))
    else localStorage.removeItem(DELETED_KEY)
  } catch {
    // Storage is blocked: the delete is sent now or not at all.
  }
}

const signedIn = () => sessionState().status === 'signedIn'

/**
 * What a merge of this device's list with the account's decides.
 * Exported for the tests: no network, no storage.
 */
export function merge(
  local: Campaign[],
  server: Campaign[],
  deleted: string[],
  locallyDeleted: string[],
): { list: Campaign[]; send: Campaign[]; remove: string[] } {
  const gone = new Set(deleted)
  const dropped = new Set(locallyDeleted)
  const byId = new Map<string, Campaign>()
  const send: Campaign[] = []
  for (const s of server) if (!dropped.has(s.id)) byId.set(s.id, s)
  const onServer = new Map(server.map((s) => [s.id, s]))
  for (const l of local) {
    if (gone.has(l.id)) continue
    const s = onServer.get(l.id)
    if (!s || l.updatedAt > s.updatedAt) {
      byId.set(l.id, l)
      send.push(l)
    }
  }
  return {
    list: [...byId.values()],
    send,
    remove: locallyDeleted.filter((id) => onServer.has(id)),
  }
}

async function put(c: Campaign): Promise<void> {
  const res = await fetch(`${API}${c.id}/`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(c),
  })
  if (res.status === 410) {
    // Deleted on another device: it goes here too.
    replaceCampaigns(allCampaigns().filter((x) => x.id !== c.id))
    return
  }
  if (!res.ok) throw new Error(`save answered ${res.status}`)
  const kept = (await res.json()) as Campaign
  // The account held a newer edit: it wins here as well.
  if (kept.updatedAt > c.updatedAt)
    replaceCampaigns(allCampaigns().map((x) => (x.id === kept.id ? kept : x)))
}

async function remove(id: string): Promise<void> {
  const res = await fetch(`${API}${id}/`, { method: 'DELETE', credentials: 'same-origin' })
  if (!res.ok) throw new Error(`delete answered ${res.status}`)
  setPendingDeletes(pendingDeletes().filter((x) => x !== id))
}

async function pull(): Promise<void> {
  setStatus('syncing')
  try {
    const res = await fetch(API, { credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) throw new Error(`list answered ${res.status}`)
    const answer = (await res.json()) as { campaigns: Campaign[]; deleted: string[] }
    const plan = merge(allCampaigns(), answer.campaigns, answer.deleted, pendingDeletes())
    replaceCampaigns(plan.list)
    await Promise.all([...plan.send.map(put), ...plan.remove.map(remove)])
    setPendingDeletes([])
    setStatus('saved')
  } catch {
    setStatus('failed')
  }
}

const waiting = new Map<string, ReturnType<typeof setTimeout>>()

function onChange(change: LocalChange) {
  if (change.kind === 'delete') {
    clearTimeout(waiting.get(change.id))
    waiting.delete(change.id)
    // Remembered either way: signed out, it is sent at the next sign-in.
    setPendingDeletes([...new Set([...pendingDeletes(), change.id])])
    if (signedIn())
      remove(change.id).then(
        () => setStatus('saved'),
        () => setStatus('failed'),
      )
    return
  }
  if (!signedIn()) return
  const { id } = change.campaign
  clearTimeout(waiting.get(id))
  setStatus('syncing')
  waiting.set(
    id,
    setTimeout(() => {
      waiting.delete(id)
      const now = allCampaigns().find((c) => c.id === id)
      if (!now) return
      put(now).then(
        () => waiting.size === 0 && setStatus('saved'),
        () => setStatus('failed'),
      )
    }, SEND_AFTER_MS),
  )
}

let started = false
function start() {
  if (started || typeof window === 'undefined') return
  started = true
  onLocalChange(onChange)
  let was = sessionState().status
  const onSession = () => {
    const now = sessionState().status
    if (now === was) return
    was = now
    if (now === 'signedIn') void pull()
    else setStatus('local')
  }
  subscribeSession(onSession)
  if (was === 'signedIn') void pull()
  // Fear the Discord bot gives a bound campaign shows when the tab comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && signedIn() && waiting.size === 0) void pull()
  })
}

function subscribe(listener: () => void) {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Where this device's campaigns are kept right now. Using it starts the sync. */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => 'local' as const,
  )
}
