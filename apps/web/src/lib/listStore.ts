/**
 * A list kept in this browser's localStorage (characters, campaigns): one external store, so every
 * component and every tab sees the same list, with a word to `lib/savedList.ts` of each change made on
 * this device. `server/savedItems.ts` is the account's side of the same lists.
 */
import type { LocalChange, SavedItem } from 'kithtown/saving/browser'
import { useSyncExternalStore } from 'react'
import { type Last, type LastKind, pruneLast } from './lastOpened'

type Item = SavedItem & { version: number }

export function createListStore<T extends Item>({
  key,
  kind,
  upgrade,
  settle = item => item,
  opensElsewhere = () => false
}: {
  /** The localStorage key. Never rename one: players' saved work lives under it. */
  key: string
  /** What the site calls one, where it remembers the last one opened. */
  kind: LastKind
  /** Fills in the fields an older save lacks. */
  upgrade: (item: T) => T
  /** Keeps an edited item within its limits. */
  settle?: (item: T) => T
  /** The last one opened may be one that is not in this list. */
  opensElsewhere?: (last: Last) => boolean
}) {
  let cache: T[] | null = null
  const listeners = new Set<() => void>()
  const changeListeners = new Set<(change: LocalChange<T>) => void>()

  const known = (x: unknown): x is T => (x as T | null)?.version === 1

  function read(): T[] {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (!Array.isArray(raw)) return []
      return raw.filter((x): x is T => known(x) && typeof x.id === 'string').map(upgrade)
    } catch {
      return []
    }
  }

  // Another tab wrote the list: read it again, even while no component here is listening.
  if (typeof window !== 'undefined')
    window.addEventListener('storage', e => {
      if (e.key === key) cache = null
    })

  function all(): T[] {
    if (!cache) cache = read()
    return cache
  }

  /** Writes the list, without telling the account's sync. */
  function write(list: T[]) {
    cache = list
    try {
      localStorage.setItem(key, JSON.stringify(list))
    } catch {
      // Storage is full or blocked: the session keeps working from memory.
    }
    pruneLast(kind, last => opensElsewhere(last) || list.some(x => x.id === last.id))
    for (const l of listeners) l()
  }

  function subscribe(listener: () => void) {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return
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

  const tell = (change: LocalChange<T>) => {
    for (const l of changeListeners) l(change)
  }

  return {
    all,
    write,
    tell,
    /** Tells `sync.ts` of each one saved or deleted on this device. */
    onLocalChange(listener: (change: LocalChange<T>) => void): () => void {
      changeListeners.add(listener)
      return () => changeListeners.delete(listener)
    },
    /** The list as a sync settled it: written here without being reported back as a local change. */
    replace(list: unknown[]) {
      write(
        list
          .filter(known)
          .map(upgrade)
          .sort((a, b) => b.updatedAt - a.updatedAt)
      )
    },
    useList: (): T[] => useSyncExternalStore(subscribe, all),
    /** Puts new ones first in the list. */
    add(items: T[]) {
      write([...items, ...all()])
      for (const item of items) tell({ kind: 'save', item })
    },
    /** `source`: what made the change, where it was not the player (`BY_SITE`). */
    update(id: string, change: (item: T) => T, source?: string) {
      let saved: T | undefined
      let was: T | undefined
      write(
        all().map(x => {
          if (x.id !== id) return x
          const next = change(x)
          if (next === x) return x
          // Later than the copy it changes, even when another device's clock runs ahead.
          saved = { ...settle(next), updatedAt: Math.max(Date.now(), x.updatedAt + 1) }
          was = x
          return saved
        })
      )
      if (saved && was) tell({ kind: 'save', item: saved, was, source })
    }
  }
}
