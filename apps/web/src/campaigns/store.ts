/**
 * Campaigns live in this browser's localStorage, like the Builder's characters,
 * until Discord sign-in and D1 arrive. One external store for every component
 * and tab; hash routes so a campaign and an encounter have a link.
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

export function useCampaigns(): Campaign[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export function createCampaign(): Campaign {
  const c = newCampaign(uid())
  write([c, ...snapshot()])
  return c
}

export function updateCampaign(id: string, change: (c: Campaign) => Campaign) {
  write(
    snapshot().map((c) => {
      if (c.id !== id) return c
      const next = change(c)
      return next === c ? c : { ...next, updatedAt: Date.now() }
    }),
  )
}

export function deleteCampaign(id: string) {
  write(snapshot().filter((c) => c.id !== id))
}

/* ---- Hash routes: #/ list, #/g/<id> campaign, #/g/<id>/e/<eid>[/run] ---- */

export type Route =
  | { view: 'list' }
  | { view: 'campaign'; id: string }
  | { view: 'encounter'; id: string; eid: string }
  | { view: 'run'; id: string; eid: string }

export function parse(hash: string): Route {
  const [, g, id, e, eid, run] = hash.replace(/^#/, '').split('/')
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
}
