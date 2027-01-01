/**
 * Characters live in this browser's localStorage (local-first, as PLAN.md's
 * Phase 3 says), and, for someone signed in, in their account too (`sync.ts`
 * listens here), in a store of `lib/listStore.ts`.
 */

import type { GmCopy } from 'kithtown/saving/browser'
import { createListStore } from '../lib/listStore'
import { newId } from '../lib/newId'
import { putBack } from '../lib/undo'
import { routeHook } from '../lib/useRoute'
import { type Character, clampPlay, newCharacter, setClass, upgrade } from './character'
import { forgetLocal, readLocal, writeLocal } from './portrait'

const store = createListStore<Character>({
  key: 'duality.characters.v1',
  kind: 'character',
  upgrade,
  settle: clampPlay
})

export const {
  all: allCharacters,
  replace: replaceCharacters,
  useList: useCharacters,
  onLocalChange
} = store

/** Nothing chosen or written on it yet, beyond the class it was started with. */
const untouched = (c: Character, slug: string | null): boolean => {
  const fresh = upgrade({ ...started(c.id, slug), updatedAt: c.updatedAt })
  return JSON.stringify(sorted(upgrade(c))) === JSON.stringify(sorted(fresh))
}
const started = (id: string, slug: string | null) =>
  slug ? setClass(newCharacter(id), slug) : newCharacter(id)
/** The same fields in one order, however the copy was made. */
export const sorted = (x: unknown): unknown =>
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
  const empty = allCharacters().find(c => untouched(c, slug) || untouched(c, null))
  if (!empty) {
    // A duplicated tab has the same draft, which the other may have saved since.
    const kept = readDraft()?.c.id
    const free = kept && !allCharacters().some(c => c.id === kept)
    const c = started(free ? kept : newId(), slug)
    setDraft({ c, slug })
    return c
  }
  if (slug) updateCharacter(empty.id, c => setClass(c, slug))
  return empty
}

/** Save a character made elsewhere (the quick start) as a new one. */
export function addCharacter(c: Character): Character {
  store.add([c])
  return c
}

/** Characters from an imported file, already given ids of their own, put first in the list. */
export function addCharacters(list: Character[]) {
  store.add(list.map(c => clampPlay(upgrade(c))))
}

/** The first change that makes the draft somebody puts it in the list. */
function updateDraft({ c, slug }: Draft, change: (c: Character) => Character) {
  const next = change(c)
  if (next === c || untouched(next, slug)) return
  setDraft(null)
  addCharacter({ ...clampPlay(next), updatedAt: Date.now() })
}

/**
 * ---- A player's sheet its GM has open (`campaigns/gmCopy.ts`): in no list here, and what the sheet
 * writes of it goes to the player's account. ----
 */
let gmCopy: { id: string; copy: GmCopy<Character> } | null = null
/** Answers how to let go of it. */
export function holdGmCopy(id: string, copy: GmCopy<Character>): () => void {
  const held = { id, copy }
  gmCopy = held
  return () => {
    if (gmCopy === held) gmCopy = null
  }
}
/** A character as it is now, wherever it is kept. */
export const characterNow = (id: string): Character | undefined =>
  gmCopy?.id === id
    ? (gmCopy.copy.state().item ?? undefined)
    : allCharacters().find(c => c.id === id)

export function updateCharacter(id: string, change: (c: Character) => Character, source?: string) {
  if (gmCopy?.id === id) return gmCopy.copy.update(change)
  const fresh = readDraft()
  if (fresh?.c.id === id && !allCharacters().some(c => c.id === id))
    return updateDraft(fresh, change)
  store.update(id, change, source)
}

/** Deletes a character, and answers how to put it back, as it was and where it was. */
export function deleteCharacter(id: string): (sameId: boolean) => void {
  const at = allCharacters().findIndex(c => c.id === id)
  const was = allCharacters()[at]
  const picture = readLocal(id)
  store.write(allCharacters().filter(c => c.id !== id))
  forgetLocal(id)
  store.tell({ kind: 'delete', id, hold: true })
  return sameId => {
    if (!was || (sameId && allCharacters().some(c => c.id === id))) return
    const back = sameId ? was : { ...was, id: newId() }
    try {
      if (picture) writeLocal(back.id, picture)
    } catch {
      // No room for the picture any more: the character comes back without it.
    }
    store.write(putBack(allCharacters(), back, at))
    store.tell({ kind: 'save', item: back })
  }
}

/**
 * ---- Routes, real paths under /build/ (`lib/router.ts`): /build/ (roster), /build/quick/,
 * /build/?class=<class> (starts one of that class), /build/?new (starts one),
 * /build/c/<id>/ (sheet; /features/, /gear/, /story/, /log/ and /party/ are its other pages), /build/c/<id>/build/<step>/, /build/c/<id>/level/,
 * /build/c/<id>/cards/ (print-and-play cards).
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

export const BASE = '/build/'

/** The page an address's last part names, the Sheet for anything else. */
const OTHER_PAGES: readonly string[] = ['features', 'gear', 'story', 'log', 'party']
export const sheetPage = (part: string | undefined): SheetPage =>
  part && OTHER_PAGES.includes(part) ? (part as SheetPage) : 'sheet'

export function parse(parts: string[], search = ''): Route {
  const query = new URLSearchParams(parts.length ? '' : search)
  if (query.get('class') || query.has('new')) return { view: 'new', class: query.get('class') }
  const [c, id, build, step] = parts
  if (c === 'quick') return { view: 'quick' }
  if (c !== 'c' || !id) return { view: 'roster' }
  if (build === 'level') return { view: 'level', id }
  if (build === 'cards') return { view: 'cards', id }
  if (build === 'build') return { view: 'build', id, step }
  return { view: 'sheet', id, page: sheetPage(build) }
}

export const useRoute = routeHook<Route>(BASE, parse, { view: 'roster' })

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
  build: (id: string, step?: string) => `${BASE}c/${id}/build/${step ? `${step}/` : ''}`
}
