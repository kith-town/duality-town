/**
 * Characters live in this browser's localStorage (local-first, as PLAN.md's
 * Phase 3 says), and, for someone signed in, in their account too (`sync.ts`
 * listens here). One external store, so every component and every tab sees
 * the same list.
 */
import { useSyncExternalStore } from 'react'
import { routeParts, subscribeRoute } from '../lib/router'
import { type Character, clampPlay, newCharacter, upgrade } from './character'
import { forgetLocal } from './portrait'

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

/** What `sync.ts` hears: a character saved or deleted on this device. */
export type LocalChange = { kind: 'save'; character: Character } | { kind: 'delete'; id: string }
const changeListeners = new Set<(change: LocalChange) => void>()
export function onLocalChange(listener: (change: LocalChange) => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}
const tell = (change: LocalChange) => {
  for (const l of changeListeners) l(change)
}

export const allCharacters = (): Character[] => snapshot()

/** The list as a sync settled it: written here without being reported back as a local change. */
export function replaceCharacters(list: unknown[]): void {
  write(
    list
      .filter((c): c is Character => (c as Character)?.version === 1)
      .map(upgrade)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )
}

export function useCharacters(): Character[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export const newId = () => crypto.randomUUID().slice(0, 8)

export function createCharacter(): Character {
  return addCharacter(newCharacter(newId()))
}

/** Save a character made elsewhere (the quick start) as a new one. */
export function addCharacter(c: Character): Character {
  write([c, ...snapshot()])
  tell({ kind: 'save', character: c })
  return c
}

/** Characters from an imported file, already given ids of their own, put first in the list. */
export function addCharacters(list: Character[]) {
  const added = list.map((c) => clampPlay(upgrade(c)))
  write([...added, ...snapshot()])
  for (const character of added) tell({ kind: 'save', character })
}

export function updateCharacter(id: string, change: (c: Character) => Character) {
  let saved: Character | undefined
  write(
    snapshot().map((c) => {
      if (c.id !== id) return c
      const next = change(c)
      if (next === c) return c
      saved = { ...clampPlay(next), updatedAt: Date.now() }
      return saved
    }),
  )
  if (saved) tell({ kind: 'save', character: saved })
}

export function deleteCharacter(id: string) {
  write(snapshot().filter((c) => c.id !== id))
  forgetLocal(id)
  tell({ kind: 'delete', id })
}

/**
 * ---- Routes, real paths under /build/ (`lib/router.ts`): /build/ (roster), /build/quick/,
 * /build/c/<id>/ (sheet), /build/c/<id>/build/<step>/, /build/c/<id>/level/,
 * /build/c/<id>/cards/ (print-and-play cards), /build/s/<token>/ (an old shared-sheet link).
 * A sheet's address is its link: anyone without the character opens it read-only. ----
 */

export type Route =
  | { view: 'roster' }
  | { view: 'quick' }
  | { view: 'sheet'; id: string }
  | { view: 'build'; id: string; step: string | undefined }
  | { view: 'level'; id: string }
  | { view: 'cards'; id: string }
  | { view: 'shared'; token: string }

export const BASE = '/build/'

export function parse(parts: string[]): Route {
  const [c, id, build, step] = parts
  if (c === 's' && id) return { view: 'shared', token: id }
  if (c === 'quick') return { view: 'quick' }
  if (c !== 'c' || !id) return { view: 'roster' }
  if (build === 'level') return { view: 'level', id }
  if (build === 'cards') return { view: 'cards', id }
  return build === 'build' ? { view: 'build', id, step } : { view: 'sheet', id }
}

let lastPath = ''
let lastRoute: Route = { view: 'roster' }
export function useRoute(): Route {
  return useSyncExternalStore(
    (listener) => subscribeRoute(BASE, listener),
    () => {
      if (window.location.pathname !== lastPath) {
        lastPath = window.location.pathname
        lastRoute = parse(routeParts(BASE, window.location))
      }
      return lastRoute
    },
    () => lastRoute,
  )
}

export const href = {
  roster: BASE,
  quick: `${BASE}quick/`,
  sheet: (id: string) => `${BASE}c/${id}/`,
  level: (id: string) => `${BASE}c/${id}/level/`,
  cards: (id: string) => `${BASE}c/${id}/cards/`,
  shared: (token: string) => `${BASE}s/${token}/`,
  build: (id: string, step?: string) => `${BASE}c/${id}/build/${step ? `${step}/` : ''}`,
}
