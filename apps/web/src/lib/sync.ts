/**
 * Keeps a signed-in visitor's list (their characters, their campaigns) in their
 * account as well as in this browser. `builder/sync.ts` and `campaigns/sync.ts`
 * each make one with `createAccountSync`.
 *
 * The browser's copy stays the one the screens read and write, so nothing
 * waits on the network and they work signed out and offline. On sign-in the
 * two lists are merged by `updatedAt`, newest edit winning per item; after
 * that every local save is sent, a moment after the last keystroke.
 */
import { useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from './auth/session'

const SEND_AFTER_MS = 800

export type SyncStatus =
  /** Signed out: this browser only. */
  | 'local'
  | 'syncing'
  | 'saved'
  /** Signed in, but the last send did not arrive; it is retried on the next change. */
  | 'failed'

/** What a store tells its sync: an item saved or deleted on this device. */
export type LocalChange<T> = { kind: 'save'; item: T } | { kind: 'delete'; id: string }

type Synced = { id: string; updatedAt: number }

export type AccountSyncOptions<T extends Synced, Name extends string> = {
  /** The account's list, with its trailing slash; an item is at `<api><id>/`. */
  api: string
  /** The list's name in the account's answer. */
  listName: Name
  /**
   * The localStorage key for ids deleted on this device that the account has not
   * been told about yet. Never rename one: players' unsent deletes live under it.
   */
  deletedKey: string
  /** The store's list as it is now. */
  all: () => T[]
  /** Writes a settled list to the store, without it coming back as a local change. */
  replace: (list: T[]) => void
  onLocalChange: (listener: (change: LocalChange<T>) => void) => () => void
  /** Runs once a pull has settled and its sends have arrived. */
  afterPull?: () => Promise<void>
}

export type AccountSync = {
  /** Hears each change of status. The first call starts the sync. */
  subscribe: (listener: () => void) => () => void
  status: () => SyncStatus
  /** Where this device's list is kept right now. Using it starts the sync. */
  useSyncStatus: () => SyncStatus
}

const signedIn = () => sessionState().status === 'signedIn'

/**
 * What a merge of this device's list with the account's decides.
 * Exported for the tests: no network, no storage.
 */
export function merge<T extends Synced>(
  local: T[],
  server: T[],
  deleted: string[],
  locallyDeleted: string[]
): { list: T[]; send: T[]; remove: string[] } {
  const gone = new Set(deleted)
  const dropped = new Set(locallyDeleted)
  const byId = new Map<string, T>()
  const send: T[] = []
  for (const s of server) if (!dropped.has(s.id)) byId.set(s.id, s)
  const onServer = new Map(server.map(s => [s.id, s]))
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
    remove: locallyDeleted.filter(id => onServer.has(id))
  }
}

/** One list's sync with the account. Each list makes its own, once, at module level. */
export function createAccountSync<T extends Synced, Name extends string>({
  api,
  listName,
  deletedKey,
  all,
  replace,
  onLocalChange,
  afterPull
}: AccountSyncOptions<T, Name>): AccountSync {
  let status: SyncStatus = 'local'
  const listeners = new Set<() => void>()
  function setStatus(next: SyncStatus) {
    if (status === next) return
    status = next
    for (const l of listeners) l()
  }

  function pendingDeletes(): string[] {
    try {
      const raw = JSON.parse(localStorage.getItem(deletedKey) ?? '[]')
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }
  function setPendingDeletes(ids: string[]) {
    try {
      if (ids.length) localStorage.setItem(deletedKey, JSON.stringify(ids))
      else localStorage.removeItem(deletedKey)
    } catch {
      // Storage is blocked: the delete is sent now or not at all.
    }
  }

  async function put(c: T): Promise<void> {
    const res = await fetch(`${api}${c.id}/`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(c)
    })
    if (res.status === 410) {
      // Deleted on another device: it goes here too.
      replace(all().filter(x => x.id !== c.id))
      return
    }
    if (!res.ok) throw new Error(`save answered ${res.status}`)
    const kept = (await res.json()) as T
    // The account held a newer edit: it wins here as well.
    if (kept.updatedAt > c.updatedAt) replace(all().map(x => (x.id === kept.id ? kept : x)))
  }

  async function remove(id: string): Promise<void> {
    const res = await fetch(`${api}${id}/`, { method: 'DELETE', credentials: 'same-origin' })
    if (!res.ok) throw new Error(`delete answered ${res.status}`)
    setPendingDeletes(pendingDeletes().filter(x => x !== id))
  }

  async function pull(): Promise<void> {
    setStatus('syncing')
    try {
      const res = await fetch(api, { credentials: 'same-origin', cache: 'no-store' })
      if (!res.ok) throw new Error(`list answered ${res.status}`)
      const answer = (await res.json()) as Record<Name, T[]> & { deleted: string[] }
      const plan = merge(all(), answer[listName], answer.deleted, pendingDeletes())
      replace(plan.list)
      await Promise.all([...plan.send.map(put), ...plan.remove.map(remove)])
      setPendingDeletes([])
      setStatus('saved')
      await afterPull?.()
    } catch {
      setStatus('failed')
    }
  }

  const waiting = new Map<string, ReturnType<typeof setTimeout>>()

  function onChange(change: LocalChange<T>) {
    if (change.kind === 'delete') {
      clearTimeout(waiting.get(change.id))
      waiting.delete(change.id)
      // Remembered either way: signed out, it is sent at the next sign-in.
      setPendingDeletes([...new Set([...pendingDeletes(), change.id])])
      if (signedIn())
        remove(change.id).then(
          () => setStatus('saved'),
          () => setStatus('failed')
        )
      return
    }
    if (!signedIn()) return
    const { id } = change.item
    clearTimeout(waiting.get(id))
    setStatus('syncing')
    waiting.set(
      id,
      setTimeout(() => {
        waiting.delete(id)
        const now = all().find(c => c.id === id)
        if (!now) return
        put(now).then(
          () => waiting.size === 0 && setStatus('saved'),
          () => setStatus('failed')
        )
      }, SEND_AFTER_MS)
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
    // What changed elsewhere (a sheet the Discord bot marked, the Fear it gave) shows when the tab comes back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && signedIn() && waiting.size === 0) void pull()
    })
  }

  function subscribe(listener: () => void) {
    start()
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return {
    subscribe,
    status: () => status,
    useSyncStatus: () =>
      useSyncExternalStore(
        subscribe,
        () => status,
        () => 'local' as const
      )
  }
}
