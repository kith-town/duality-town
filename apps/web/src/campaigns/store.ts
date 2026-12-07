/**
 * Campaigns live in this browser's localStorage, like the Builder's characters,
 * and, for someone signed in, in their account too (`sync.ts` listens here).
 * One external store for every component and tab; hash routes so a campaign
 * and an encounter have a link.
 */
import { useSyncExternalStore } from 'react'
import { type Campaign, newCampaign, uid, upgrade } from './campaign'

const KEY = 'duality.campaigns.v1'

let cache: Campaign[] | null = null
const listeners = new Set<() => void>()

function read(): Campaign[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((c): c is Campaign => c?.version === 1 && typeof c.id === 'string')
      .map(upgrade)
  } catch {
    return []
  }
}

function snapshot(): Campaign[] {
  if (!cache) cache = read()
  return cache
}

function write(list: Campaign[]) {
  cache = list
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage is full or blocked: keep working from memory.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    cache = null
    listener()
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** What `sync.ts` hears: a campaign saved or deleted on this device. */
export type LocalChange = { kind: 'save'; campaign: Campaign } | { kind: 'delete'; id: string }
const changeListeners = new Set<(change: LocalChange) => void>()
export function onLocalChange(listener: (change: LocalChange) => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}
const tell = (change: LocalChange) => {
  for (const l of changeListeners) l(change)
}

export const allCampaigns = (): Campaign[] => snapshot()

/** The list as a sync settled it: written here without being reported back as a local change. */
export function replaceCampaigns(list: unknown[]): void {
  write(
    list
      .filter((c): c is Campaign => (c as Campaign)?.version === 1)
      .map(upgrade)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )
}

export function useCampaigns(): Campaign[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export function createCampaign(): Campaign {
  const c = newCampaign(uid())
  write([c, ...snapshot()])
  tell({ kind: 'save', campaign: c })
  return c
}

export function updateCampaign(id: string, change: (c: Campaign) => Campaign) {
  let saved: Campaign | undefined
  write(
    snapshot().map((c) => {
      if (c.id !== id) return c
      const next = change(c)
      if (next === c) return c
      saved = { ...next, updatedAt: Date.now() }
      return saved
    }),
  )
  if (saved) tell({ kind: 'save', campaign: saved })
}

export function deleteCampaign(id: string) {
  write(snapshot().filter((c) => c.id !== id))
  tell({ kind: 'delete', id })
}

/*
 * ---- Hash routes: #/ list, #/g/<id> campaign, #/g/<id>/e/<eid>[/run],
 * #/t/<table id> a live table as a player sees it, #/join/<invite> ----
 */

export type Route =
  | { view: 'list' }
  | { view: 'campaign'; id: string }
  | { view: 'encounter'; id: string; eid: string }
  | { view: 'run'; id: string; eid: string }
  | { view: 'table'; table: string }
  | { view: 'join'; invite: string }

export function parse(hash: string): Route {
  const [, g, id, e, eid, run] = hash.replace(/^#/, '').split('/')
  if (g === 't' && id) return { view: 'table', table: id }
  if (g === 'join' && id) return { view: 'join', invite: id }
  if (g !== 'g' || !id) return { view: 'list' }
  if (e === 'e' && eid)
    return run === 'run' ? { view: 'run', id, eid } : { view: 'encounter', id, eid }
  return { view: 'campaign', id }
}

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

let lastHash = ''
let lastRoute: Route = { view: 'list' }
export function useRoute(): Route {
  return useSyncExternalStore(subscribeHash, () => {
    if (window.location.hash !== lastHash) {
      lastHash = window.location.hash
      lastRoute = parse(lastHash)
    }
    return lastRoute
  })
}

export const href = {
  list: '#/',
  campaign: (id: string) => `#/g/${id}`,
  encounter: (id: string, eid: string) => `#/g/${id}/e/${eid}`,
  run: (id: string, eid: string) => `#/g/${id}/e/${eid}/run`,
  table: (table: string) => `#/t/${table}`,
}
