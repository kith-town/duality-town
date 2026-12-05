/**
 * Characters live in this browser's localStorage (local-first, as PLAN.md's
 * Phase 3 says); accounts and sharing come later. One external store, so every
 * component and every tab sees the same list.
 */
import { useSyncExternalStore } from 'react'
import { type Character, clampPlay, newCharacter, upgrade } from './character'

const KEY = 'duality.characters.v1'

let cache: Character[] | null = null
const listeners = new Set<() => void>()

function read(): Character[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((c): c is Character => c?.version === 1 && typeof c.id === 'string')
      .map(upgrade)
  } catch {
    return []
  }
}

function snapshot(): Character[] {
  if (!cache) cache = read()
  return cache
}

function write(list: Character[]) {
  cache = list
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage is full or blocked: the session keeps working from memory.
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

export function useCharacters(): Character[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export function createCharacter(): Character {
  const c = newCharacter(crypto.randomUUID().slice(0, 8))
  write([c, ...snapshot()])
  return c
}

export function updateCharacter(id: string, change: (c: Character) => Character) {
  write(
    snapshot().map((c) => {
      if (c.id !== id) return c
      const next = change(c)
      return next === c ? c : { ...clampPlay(next), updatedAt: Date.now() }
    }),
  )
}

export function deleteCharacter(id: string) {
  write(snapshot().filter((c) => c.id !== id))
}

/* ---- Hash routes: #/ (roster), #/c/<id> (sheet), #/c/<id>/build/<step> ---- */

export type Route =
  | { view: 'roster' }
  | { view: 'sheet'; id: string }
  | { view: 'build'; id: string; step: string | undefined }
  | { view: 'level'; id: string }

function parse(hash: string): Route {
  const [, c, id, build, step] = hash.replace(/^#/, '').split('/')
  if (c !== 'c' || !id) return { view: 'roster' }
  if (build === 'level') return { view: 'level', id }
  return build === 'build' ? { view: 'build', id, step } : { view: 'sheet', id }
}

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

let lastHash = ''
let lastRoute: Route = { view: 'roster' }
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
  roster: '#/',
  sheet: (id: string) => `#/c/${id}`,
  level: (id: string) => `#/c/${id}/level`,
  build: (id: string, step?: string) => `#/c/${id}/build${step ? `/${step}` : ''}`,
}
