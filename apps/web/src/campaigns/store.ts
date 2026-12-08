/**
 * Campaigns live in this browser's localStorage, like the Builder's characters,
 * and, for someone signed in, in their account too (`sync.ts` listens here).
 * One external store for every component and tab; hash routes so a campaign
 * and an encounter have a link.
 */
import { useSyncExternalStore } from 'react'
import { type Campaign, newCampaign, uid, upgrade } from './campaign'
import type { SrdAdversary, SrdEnvironment } from './data'
import {
  adaptAdversary,
  adaptEnvironment,
  type HomebrewKind,
  newAdversary,
  newEnvironment,
  withoutEntry,
} from './homebrew'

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

/** Campaigns from an imported file, already given ids of their own, put first in the list. */
export function addCampaigns(list: Campaign[]) {
  write([...list, ...snapshot()])
  for (const campaign of list) tell({ kind: 'save', campaign })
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

/* ---- Homebrew, kept inside its campaign ---- */

/** Add a homebrew entry, blank or adapted from an SRD one, and answer its slug. */
export function addHomebrew(
  id: string,
  kind: HomebrewKind,
  tier: number,
  from?: SrdAdversary | SrdEnvironment,
): string {
  let slug = ''
  updateCampaign(id, (c) => {
    if (kind === 'adversary') {
      const a = from ? adaptAdversary(from as SrdAdversary) : newAdversary(tier)
      slug = a.slug
      return { ...c, homebrew: { ...c.homebrew, adversaries: [a, ...c.homebrew.adversaries] } }
    }
    const e = from ? adaptEnvironment(from as SrdEnvironment) : newEnvironment(tier)
    slug = e.slug
    return { ...c, homebrew: { ...c.homebrew, environments: [e, ...c.homebrew.environments] } }
  })
  return slug
}

/** Remove a homebrew entry, and take it out of every encounter that used it. */
export function deleteHomebrew(id: string, slug: string) {
  updateCampaign(id, (c) => ({
    ...c,
    homebrew: {
      adversaries: c.homebrew.adversaries.filter((a) => a.slug !== slug),
      environments: c.homebrew.environments.filter((e) => e.slug !== slug),
    },
    encounters: withoutEntry(c.encounters, slug),
  }))
}

/*
 * ---- Hash routes: #/ list, #/g/<id> campaign, #/g/<id>/e/<eid>[/run],
 * #/g/<id>/h/<slug>[/e/<eid>] a homebrew entry (opened from an encounter),
 * #/g/<id>/pc/<account> a player's sheet as the GM sees it, #/g/<id>/rules the
 * campaign's rules,
 * #/t/<table id> a live table as a player sees it, #/t/<table id>/pc/<account>
 * a fellow player's sheet, #/join/<invite> ----
 */

export type Route =
  | { view: 'list' }
  | { view: 'campaign'; id: string }
  | { view: 'encounter'; id: string; eid: string }
  | { view: 'run'; id: string; eid: string }
  | { view: 'homebrew'; id: string; slug: string; back: string | null }
  | { view: 'pc'; id: string; account: string }
  | { view: 'rules'; id: string }
  | { view: 'table'; table: string }
  | { view: 'tablePc'; table: string; account: string }
  | { view: 'join'; invite: string }

export function parse(hash: string): Route {
  const [, g, id, e, eid, run, back] = hash.replace(/^#/, '').split('/')
  if (g === 't' && id)
    return e === 'pc' && eid
      ? { view: 'tablePc', table: id, account: eid }
      : { view: 'table', table: id }
  if (g === 'join' && id) return { view: 'join', invite: id }
  if (g !== 'g' || !id) return { view: 'list' }
  if (e === 'pc' && eid) return { view: 'pc', id, account: eid }
  if (e === 'rules') return { view: 'rules', id }
  if (e === 'h' && eid)
    return { view: 'homebrew', id, slug: eid, back: run === 'e' && back ? back : null }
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
  homebrew: (id: string, slug: string, back?: string) =>
    `#/g/${id}/h/${slug}${back ? `/e/${back}` : ''}`,
  /** A player's sheet: from the GM's campaign, or from a table the viewer plays at. */
  pc: (id: string, account: string) => `#/g/${id}/pc/${account}`,
  rules: (id: string) => `#/g/${id}/rules`,
  table: (table: string) => `#/t/${table}`,
  tablePc: (table: string, account: string) => `#/t/${table}/pc/${account}`,
}
