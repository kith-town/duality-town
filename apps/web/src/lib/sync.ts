/**
 * Keeps a signed-in visitor's list (their characters, their campaigns) in their
 * account as well as in this browser. `builder/sync.ts` and `campaigns/sync.ts`
 * each make one with `createAccountSync`.
 *
 * The browser's copy stays the one the screens read and write, so nothing
 * waits on the network and they work signed out and offline. On sign-in the
 * two lists are merged by `updatedAt`, newest edit winning per item; after
 * that every local save is sent, a moment after the last keystroke.
 *
 * Whose copy it is stays written beside it (`Holding`). Signing out removes it
 * (`lib/signOut.ts`, by `kept`); a session that lapsed leaves it for the same
 * account's next sign-in, and another account's sign-in drops it. What was made
 * signed out is nobody's yet, and joins whoever signs in.
 */
import type { KeptHere } from 'kithtown/ui/sign-out'
import { useSyncExternalStore } from 'react'
import { FOR_ACCOUNT } from './auth/paths'
import { refreshSession, sessionState, subscribeSession } from './auth/session'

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
  /** The localStorage key for whose copy this is, and what of it the account has (`Holding`). */
  holdingKey: string
  /** What the player calls one, for the sign-out warning. */
  nameOf: (item: T) => string
  /** Work still being prepared on this page; signing out waits for it before it sends. */
  settle?: () => Promise<unknown>
  /** Work on an item kept outside its record that the account does not have. */
  unsavedBeside?: (item: T) => boolean
  /** Removes what is kept beside an item's record (artwork, rolls). */
  forget?: (id: string) => void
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
  /** This list, for sign-out: what the account lacks, sending it, removing it all. */
  kept: KeptHere
  /** Drops a copy another account left here, now that this one is signed in. */
  dropAnothers: () => Promise<unknown>
  /** That account is gone: its copy here is nobody's, as if made signed out. */
  disown: (account: string) => void
}

/**
 * Whose copy is in this browser: the account, and each item's `updatedAt` as
 * the account has it (0: never sent). An item not here was made signed out.
 */
type Holding = { account: string; at: Record<string, number> }

const accountId = (): string | null => {
  const s = sessionState()
  return s.status === 'signedIn' ? s.account.account : null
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
  afterPull,
  holdingKey,
  nameOf,
  settle,
  unsavedBeside,
  forget
}: AccountSyncOptions<T, Name>): AccountSync {
  let status: SyncStatus = 'local'
  const listeners = new Set<() => void>()
  function setStatus(settled: SyncStatus) {
    // A send that answers after the session ended has no say.
    const next = accountId() === null ? 'local' : settled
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

  /** The holding while storage would not take it. */
  let unwritten: Holding | null = null
  function holding(): Holding | null {
    if (unwritten) return unwritten
    try {
      const raw = JSON.parse(localStorage.getItem(holdingKey) ?? 'null')
      return typeof raw?.account === 'string' && raw.at && typeof raw.at === 'object' ? raw : null
    } catch {
      return null
    }
  }
  function setHolding(next: Holding | null) {
    unwritten = null
    try {
      if (next) localStorage.setItem(holdingKey, JSON.stringify(next))
      else localStorage.removeItem(holdingKey)
    } catch {
      unwritten = next
    }
  }
  /** Notes what the account has of an item (0: nothing yet), unless this copy is another's. */
  function note(id: string, updatedAt: number) {
    const account = accountId()
    const held = holding()
    if (account === null || (held && held.account !== account)) return
    setHolding({ account, at: { ...held?.at, [id]: updatedAt } })
  }

  /** A request for this list, for the account whose copy it is; refused when another is signed in. */
  async function ask(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: { ...init.headers, [FOR_ACCOUNT]: holding()?.account ?? accountId() ?? '' }
    })
    // Someone else signed in since, in another tab: learn who, and start over as them.
    if (res.status === 409) {
      void refreshSession()
      throw new Error('another account is signed in')
    }
    return res
  }

  /** Counts the times the copy was removed: an answer asked for before one writes nothing after it. */
  let removals = 0

  const waiting = new Map<string, ReturnType<typeof setTimeout>>()
  function stopWaiting() {
    for (const timer of waiting.values()) clearTimeout(timer)
    waiting.clear()
  }

  const isUnsaved = (item: T, held: Holding | null) =>
    held?.at[item.id] !== item.updatedAt || unsavedBeside?.(item) === true
  function unsavedItems(): T[] {
    const held = holding()
    return all().filter(item => isUnsaved(item, held))
  }

  function removeCopy(ids: string[]) {
    removals++
    stopWaiting()
    const gone = new Set(ids)
    replace(all().filter(item => !gone.has(item.id)))
    for (const id of ids) forget?.(id)
    setPendingDeletes([])
    setHolding(null)
  }

  /**
   * Before a merge: a copy left by another account's lapsed session goes, unsent
   * edits too.
   */
  async function dropAnothers(): Promise<void> {
    const asked = removals
    // This tab may be the stale one: another may have signed someone else in since.
    if (!(await refreshSession())) throw new Error('who is signed in is not known')
    if (asked !== removals) return
    const held = holding()
    const account = accountId()
    if (held && account !== null && held.account !== account) removeCopy(Object.keys(held.at))
  }

  async function put(c: T): Promise<void> {
    const asked = removals
    const res = await ask(`${api}${c.id}/`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(c)
    })
    if (asked !== removals) return
    if (res.status === 410) {
      // Deleted on another device: it goes here too.
      replace(all().filter(x => x.id !== c.id))
      return
    }
    if (!res.ok) throw new Error(`save answered ${res.status}`)
    const kept = (await res.json()) as T
    if (asked !== removals) return
    note(kept.id, kept.updatedAt)
    // The account held a newer edit: it wins here as well.
    if (kept.updatedAt > c.updatedAt) replace(all().map(x => (x.id === kept.id ? kept : x)))
  }

  async function remove(id: string): Promise<void> {
    const res = await ask(`${api}${id}/`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`delete answered ${res.status}`)
    setPendingDeletes(pendingDeletes().filter(x => x !== id))
  }

  async function pull(): Promise<void> {
    setStatus('syncing')
    try {
      const left = holding()
      if (left && left.account !== accountId()) await dropAnothers()
      const account = accountId()
      if (account === null) return setStatus('local')
      const asked = removals
      const res = await ask(api, { cache: 'no-store' })
      if (!res.ok) throw new Error(`list answered ${res.status}`)
      const answer = (await res.json()) as Record<Name, T[]> & { deleted: string[] }
      if (asked !== removals) return
      const plan = merge(all(), answer[listName], answer.deleted, pendingDeletes())
      replace(plan.list)
      const has = new Map(answer[listName].map(item => [item.id, item.updatedAt]))
      setHolding({
        account,
        at: Object.fromEntries(plan.list.map(item => [item.id, has.get(item.id) ?? 0]))
      })
      const sends = await Promise.allSettled([...plan.send.map(put), ...plan.remove.map(remove)])
      if (asked !== removals) return
      if (sends.some(send => send.status === 'rejected')) throw new Error('not all of it was sent')
      setPendingDeletes([])
      setStatus('saved')
      await afterPull?.()
    } catch {
      setStatus('failed')
    }
  }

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
    const { id } = change.item
    // The account's from now, sent or not: a lapse before it is sent must not pass it on.
    if (holding()?.at[id] === undefined) note(id, 0)
    if (!signedIn()) return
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
    let was = accountId()
    const onSession = () => {
      const now = accountId()
      if (now === was) return
      was = now
      if (now !== null) void pull()
      else setStatus('local')
    }
    subscribeSession(onSession)
    if (was !== null) void pull()
    // Signed out in another tab, which removed the copy: this one's session is over too.
    window.addEventListener('storage', event => {
      if (event.key !== holdingKey || event.newValue !== null) return
      removals++
      stopWaiting()
      // This tab's own notes on what is gone go with it (`disown` keeps the list).
      try {
        const was = JSON.parse(event.oldValue ?? 'null') as Holding | null
        const still = new Set(all().map(item => item.id))
        for (const id of Object.keys(was?.at ?? {})) if (!still.has(id)) forget?.(id)
      } catch {
        // Unreadable: it named nothing.
      }
      void refreshSession()
    })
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

  const kept: KeptHere = {
    unsaved: () => {
      const deleted = pendingDeletes().length
      return [
        ...unsavedItems().map(nameOf),
        ...(deleted
          ? [`${deleted} deleted ${deleted === 1 ? listName.slice(0, -1) : listName}`]
          : [])
      ]
    },
    send: async () => {
      if (settle) await settle()
      stopWaiting()
      await pull()
      // What the pull could not send, or what followed it (artwork just uploaded).
      stopWaiting()
      await Promise.allSettled(unsavedItems().map(put))
    },
    clear: () => removeCopy(all().map(item => item.id))
  }

  return {
    kept,
    dropAnothers: async () => {
      const held = holding()
      if (held && signedIn() && held.account !== accountId()) await dropAnothers()
    },
    disown: account => {
      if (holding()?.account === account) setHolding(null)
    },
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
