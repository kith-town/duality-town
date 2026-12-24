/**
 * Characters live in this browser's localStorage (local-first, as PLAN.md's
 * Phase 3 says), and, for someone signed in, in their account too (`sync.ts`
 * listens here). One external store, so every component and every tab sees
 * the same list.
 */
import { useSyncExternalStore } from 'react'
import { pruneLast } from '../lib/lastOpened'
import { routeParts, subscribeRoute } from '../lib/router'
import type { LocalChange } from '../lib/sync'
import { putBack } from '../lib/undo'
import { type Character, clampPlay, newCharacter, setClass, upgrade } from './character'
import { forgetLocal, readLocal, writeLocal } from './portrait'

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

// Another tab wrote the list: read it again, even while no component here is listening.
if (typeof window !== 'undefined')
  window.addEventListener('storage', e => {
    if (e.key === KEY) cache = null
  })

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
  pruneLast('character', last => list.some(c => c.id === last.id))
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

const changeListeners = new Set<(change: LocalChange<Character>) => void>()
/** Tells `sync.ts` of each character saved or deleted on this device. */
export function onLocalChange(listener: (change: LocalChange<Character>) => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}
const tell = (change: LocalChange<Character>) => {
  for (const l of changeListeners) l(change)
}

export const allCharacters = (): Character[] => snapshot()

/** The list as a sync settled it: written here without being reported back as a local change. */
export function replaceCharacters(list: unknown[]): void {
  write(
    list
      .filter((c): c is Character => (c as Character)?.version === 1)
      .map(upgrade)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  )
}

export function useCharacters(): Character[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export const newId = () => crypto.randomUUID().slice(0, 8)

/** Nothing chosen or written on it yet, beyond the class it was started with. */
const untouched = (c: Character, slug: string | null): boolean => {
  const fresh = upgrade({ ...started(c.id, slug), updatedAt: c.updatedAt })
  return JSON.stringify(sorted(upgrade(c))) === JSON.stringify(sorted(fresh))
}
const started = (id: string, slug: string | null) =>
  slug ? setClass(newCharacter(id), slug) : newCharacter(id)
/** The same fields in one order, however the copy was made. */
const sorted = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(sorted)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.entries(x)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v)])
        )
      : x

/**
 * ---- A new character is only this tab's until something is chosen or written on it, so looking at
 * the builder leaves nothing in the list. It is kept over a reload. ----
 */
const DRAFT = 'duality.characters.draft'
type Draft = { c: Character; slug: string | null }
let draft: Draft | null | undefined

function readDraft(): Draft | null {
  if (draft !== undefined) return draft
  draft = null
  try {
    const raw = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null')
    if (raw?.c?.version === 1 && typeof raw.c.id === 'string')
      draft = { c: upgrade(raw.c), slug: raw.slug ?? null }
  } catch {
    // Unreadable, or storage is blocked: there is none.
  }
  return draft
}
function setDraft(next: Draft | null) {
  draft = next
  try {
    if (next) sessionStorage.setItem(DRAFT, JSON.stringify(next))
    else sessionStorage.removeItem(DRAFT)
  } catch {
    // Storage is blocked: it lasts until a reload.
  }
}
/** The new character with this id that is in no list yet. */
export const draftWith = (id: string): Character | undefined => {
  const c = readDraft()?.c
  return c?.id === id ? c : undefined
}

/** A new character, of a class if one is named: an empty one started before is used first. */
export function createCharacter(slug: string | null = null): Character {
  const empty = snapshot().find(c => untouched(c, slug) || untouched(c, null))
  if (!empty) {
    // A duplicated tab has the same draft, which the other may have saved since.
    const kept = readDraft()?.c.id
    const free = kept && !snapshot().some(c => c.id === kept)
    const c = started(free ? kept : newId(), slug)
    setDraft({ c, slug })
    return c
  }
  if (slug) updateCharacter(empty.id, c => setClass(c, slug))
  return empty
}

/** Save a character made elsewhere (the quick start) as a new one. */
export function addCharacter(c: Character): Character {
  write([c, ...snapshot()])
  tell({ kind: 'save', item: c })
  return c
}

/** Characters from an imported file, already given ids of their own, put first in the list. */
export function addCharacters(list: Character[]) {
  const added = list.map(c => clampPlay(upgrade(c)))
  write([...added, ...snapshot()])
  for (const character of added) tell({ kind: 'save', item: character })
}

/** The first change that makes the draft somebody puts it in the list. */
function updateDraft({ c, slug }: Draft, change: (c: Character) => Character) {
  const next = change(c)
  if (next === c || untouched(next, slug)) return
  setDraft(null)
  addCharacter({ ...clampPlay(next), updatedAt: Date.now() })
}

export function updateCharacter(id: string, change: (c: Character) => Character) {
  const fresh = readDraft()
  if (fresh?.c.id === id && !snapshot().some(c => c.id === id)) return updateDraft(fresh, change)
  let saved: Character | undefined
  let was: Character | undefined
  write(
    snapshot().map(c => {
      if (c.id !== id) return c
      const next = change(c)
      if (next === c) return c
      // Later than the copy it changes, even when another device's clock runs ahead.
      saved = { ...clampPlay(next), updatedAt: Math.max(Date.now(), c.updatedAt + 1) }
      was = c
      return saved
    })
  )
  if (saved && was) tell({ kind: 'save', item: saved, was })
}

/** Deletes a character, and answers how to put it back, as it was and where it was. */
export function deleteCharacter(id: string): (sameId: boolean) => void {
  const at = snapshot().findIndex(c => c.id === id)
  const was = snapshot()[at]
  const picture = readLocal(id)
  write(snapshot().filter(c => c.id !== id))
  forgetLocal(id)
  tell({ kind: 'delete', id, hold: true })
  return sameId => {
    if (!was || (sameId && snapshot().some(c => c.id === id))) return
    const back = sameId ? was : { ...was, id: newId() }
    try {
      if (picture) writeLocal(back.id, picture)
    } catch {
      // No room for the picture any more: the character comes back without it.
    }
    write(putBack(snapshot(), back, at))
    tell({ kind: 'save', item: back })
  }
}

/**
 * ---- Routes, real paths under /build/ (`lib/router.ts`): /build/ (roster), /build/quick/,
 * /build/?class=<class> (starts one of that class), /build/?new (starts one),
 * /build/c/<id>/ (sheet; /features/, /gear/, /story/, /log/ and /party/ are its other pages), /build/c/<id>/build/<step>/, /build/c/<id>/level/,
 * /build/c/<id>/cards/ (print-and-play cards), /build/s/<token>/ (an old shared-sheet link; its pages stay on the token).
 * A sheet's address is its link: anyone without the character opens it read-only. ----
 */

/**
 * A character sheet's pages. The bare address is the one a turn is played from; the Party is
 * there while the character is in a campaign.
 */
export type SheetPage = 'sheet' | 'features' | 'gear' | 'story' | 'log' | 'party'

export type Route =
  | { view: 'roster' }
  | { view: 'quick' }
  | { view: 'new'; class: string | null }
  | { view: 'sheet'; id: string; page: SheetPage }
  | { view: 'build'; id: string; step: string | undefined }
  | { view: 'level'; id: string }
  | { view: 'cards'; id: string }
  | { view: 'shared'; token: string; page: SheetPage }

export const BASE = '/build/'

/** The page an address's last part names, the Sheet for anything else. */
const OTHER_PAGES: readonly string[] = ['features', 'gear', 'story', 'log', 'party']
export const sheetPage = (part: string | undefined): SheetPage =>
  part && OTHER_PAGES.includes(part) ? (part as SheetPage) : 'sheet'

export function parse(parts: string[], search = ''): Route {
  const query = new URLSearchParams(parts.length ? '' : search)
  if (query.get('class') || query.has('new')) return { view: 'new', class: query.get('class') }
  const [c, id, build, step] = parts
  if (c === 's' && id) return { view: 'shared', token: id, page: sheetPage(build) }
  if (c === 'quick') return { view: 'quick' }
  if (c !== 'c' || !id) return { view: 'roster' }
  if (build === 'level') return { view: 'level', id }
  if (build === 'cards') return { view: 'cards', id }
  if (build === 'build') return { view: 'build', id, step }
  return { view: 'sheet', id, page: sheetPage(build) }
}

let lastPath = ''
let lastRoute: Route = { view: 'roster' }
export function useRoute(): Route {
  return useSyncExternalStore(
    listener => subscribeRoute(BASE, listener),
    () => {
      const { pathname, search } = window.location
      if (pathname + search !== lastPath) {
        lastPath = pathname + search
        lastRoute = parse(routeParts(BASE, window.location), search)
      }
      return lastRoute
    },
    () => lastRoute
  )
}

export const href = {
  roster: BASE,
  quick: `${BASE}quick/`,
  /** Starts a character of a class: where the class pages' button goes. */
  start: (slug: string | null) => `${BASE}?${slug ? `class=${slug}` : 'new'}`,
  sheet: (id: string) => `${BASE}c/${id}/`,
  /** The sheet's Story, Log or Party page. */
  sheetPage: (id: string, page: Exclude<SheetPage, 'sheet'>) => `${BASE}c/${id}/${page}/`,
  level: (id: string) => `${BASE}c/${id}/level/`,
  cards: (id: string) => `${BASE}c/${id}/cards/`,
  shared: (token: string, page: SheetPage = 'sheet') =>
    `${BASE}s/${token}/${page === 'sheet' ? '' : `${page}/`}`,
  build: (id: string, step?: string) => `${BASE}c/${id}/build/${step ? `${step}/` : ''}`
}
