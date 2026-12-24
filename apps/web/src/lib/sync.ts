/**
 * Keeps a signed-in visitor's list (their characters, their campaigns) in their
 * account as well as in this browser. `builder/sync.ts` and `campaigns/sync.ts`
 * each make one with `createAccountSync`.
 *
 * The browser's copy stays the one the screens read and write, so nothing
 * waits on the network and they work signed out and offline. On sign-in the
 * two lists are merged by `updatedAt`, newest edit winning per item; after
 * that every local save is sent, a moment after the last keystroke, with the
 * copy it was edited from (`savedOn.ts`). When another device saved in between,
 * the two edits are merged (`merge3.ts`), so neither device undoes the other.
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
import { createDeletes } from './deletes'
import { merge3 } from './merge3'
import { mergeLists, type Synced, same } from './mergeLists'
import { SAVED_ON } from './savedOn'
import type { SyncStatus } from './syncStatus'

const SEND_AFTER_MS = 800
/** The first and the longest pause before what did not arrive is sent again. */
const RETRY_MS = 5_000
const MAX_RETRY_MS = 120_000
/** A window that comes into focus reads the account again at most this often. */
const FOCUS_MS = 10_000
/** How often one save is merged and sent again while another device keeps saving. */
const MAX_MERGES = 4

/** What a store tells its sync: an item saved or deleted on this device. */
export type LocalChange<T> =
  /** `was`: the item before this change, unless it is new. */
  | { kind: 'save'; item: T; was?: T }
  /** `hold`: the account is told at `letGo`, and until then it can be taken back (`takeBack`). */
  | { kind: 'delete'; id: string; hold?: boolean }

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
  /** Two edits of one item, both from `base`, as one; `later` wins what both changed. */
  mergeItem?: (base: T, later: T, earlier: T) => T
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
  /** An item as the account sent it, with the fields an older save lacks filled in. */
  upgrade: (item: T) => T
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
  /** Reads the account's list again, unless an edit here is still on its way. */
  refresh: () => void
  /** Whether the account has this device's copy of an item as it is now. */
  isSaved: (id: string) => boolean
  /** Whether deleting an item here deletes it from an account too, now or at its next sign-in. */
  goesFromAccount: (id: string) => boolean
  /** Before a deleted item is put back: whether the account, which never takes a deleted id again, was not told. */
  takeBack: (id: string) => boolean
  letGo: (id: string) => void
  /** This list, for sign-out: what the account lacks, sending it, removing it all. */
  kept: KeptHere
  /** Drops a copy another account left here, now that this one is signed in. */
  dropAnothers: () => Promise<unknown>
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

/** One list's sync with the account. Each list makes its own, once, at module level. */
export function createAccountSync<T extends Synced, Name extends string>({
  api,
  listName,
  deletedKey,
  all,
  upgrade,
  replace,
  onLocalChange,
  afterPull,
  holdingKey,
  nameOf,
  settle,
  unsavedBeside,
  forget,
  mergeItem = merge3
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

  const deletes = createDeletes(deletedKey)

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

  /**
   * What each unsent edit here started from: the item as the account last sent
   * or took it. Kept in storage, as an edit may wait there over a reload and as
   * the browser's tabs share one list, and dropped once the account has the edit:
   * from then the item is its own start.
   */
  type Base = {
    from: T
    /** The stamps sent since with no answer: a save the account took all the same is known by them. */
    sent: number[]
  }
  const basesKey = `${holdingKey}.bases`
  let unwrittenBases: Record<string, Base> | null = null
  function bases(): Record<string, Base> {
    if (unwrittenBases) return unwrittenBases
    try {
      const raw = JSON.parse(localStorage.getItem(basesKey) ?? '{}')
      return raw !== null && typeof raw === 'object' ? raw : {}
    } catch {
      return {}
    }
  }
  function setBases(next: Record<string, Base>) {
    unwrittenBases = null
    try {
      localStorage.removeItem(basesKey)
      if (Object.keys(next).length) localStorage.setItem(basesKey, JSON.stringify(next))
    } catch {
      unwrittenBases = next
    }
  }
  /** The account holds `theirs`; `now` is this device's copy, kept apart only while it differs. */
  function settleBase(theirs: T, now: T | undefined) {
    const { [theirs.id]: _, ...rest } = bases()
    const unsent = now && now.updatedAt !== theirs.updatedAt
    setBases(unsent ? { ...rest, [theirs.id]: { from: theirs, sent: [] } } : rest)
  }
  function noteSent({ id, updatedAt }: T) {
    const all = bases()
    const base = all[id]
    if (base) setBases({ ...all, [id]: { ...base, sent: [...base.sent, updatedAt].slice(-9) } })
  }
  const baseOf = (item: T): T | undefined =>
    bases()[item.id]?.from ?? (holding()?.at[item.id] === item.updatedAt ? item : undefined)

  /**
   * This device's copy of an item and the account's as one: the account's own
   * object when this device adds nothing to it, null when what this one started
   * from is not known. Where both changed the same thing, the later edit wins.
   */
  function both(mine: T, theirs: T): T | null {
    const own = bases()[mine.id]?.sent.includes(theirs.updatedAt)
    const base = own ? theirs : baseOf(mine)
    if (!base) return null
    if (mine.updatedAt === base.updatedAt || same(mine, theirs)) return theirs
    if (theirs.updatedAt === base.updatedAt) return mine
    const merged =
      mine.updatedAt >= theirs.updatedAt
        ? mergeItem(base, mine, theirs)
        : mergeItem(base, theirs, mine)
    if (same(merged, theirs)) return theirs
    return { ...merged, updatedAt: Math.max(Date.now(), mine.updatedAt + 1, theirs.updatedAt + 1) }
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
    deletes.stopHolding()
    setBases({})
    const gone = new Set(ids)
    replace(all().filter(item => !gone.has(item.id)))
    for (const id of ids) forget?.(id)
    deletes.set([])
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

  /** Puts `item` in this device's list in place of its own copy, if it still has one. */
  const keep = (item: T) => replace(all().map(x => (x.id === item.id ? item : x)))

  /** Items over the account's size limit: sending one again, unchanged, changes nothing. */
  const tooLarge = new Set<string>()
  /** New campaigns refused until their GM's account is linked (`src/server/kithStart.ts`). */
  const notLinked = new Set<string>()

  async function put(c: T, merges = 0): Promise<void> {
    notLinked.delete(c.id)
    const asked = removals
    const base = baseOf(c)
    noteSent(c)
    const res = await ask(`${api}${c.id}/`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(base ? { [SAVED_ON]: String(base.updatedAt) } : {})
      },
      body: JSON.stringify(c)
    })
    if (asked !== removals) return
    if (res.status === 410) {
      // Deleted on another device: it goes here too.
      replace(all().filter(x => x.id !== c.id))
      return
    }
    if (res.status === 413) {
      tooLarge.add(c.id)
      return
    }
    if (res.status === 403) notLinked.add(c.id)
    if (!res.ok && res.status !== 412) throw new Error(`save answered ${res.status}`)
    const theirs = upgrade((await res.json()) as T)
    if (asked !== removals) return
    tooLarge.delete(c.id)
    const now = all().find(x => x.id === c.id)
    // The account took it: only what was typed since is still this device's own.
    if (res.ok && same(theirs, c)) settleBase(c, now)
    const settled = now ? (both(now, theirs) ?? theirs) : theirs
    settleBase(theirs, now ? settled : undefined)
    note(theirs.id, theirs.updatedAt)
    if (!now) return
    if (settled !== now) keep(settled)
    // Another device saved since this one last read it: the two edits, merged, go back.
    if (res.status !== 412 || settled === theirs) return
    if (merges >= MAX_MERGES) throw new Error('another device keeps saving')
    return put(settled, merges + 1)
  }

  /** Whether the account lacks this copy of an item. */
  const isUnsent = (item: T) => holding()?.at[item.id] !== item.updatedAt

  /**
   * Sends an item as it is by then, after any send of it already on its way: two
   * at once would have this device refused over its own save.
   */
  const sending = new Map<string, Promise<void>>()
  function send(id: string): Promise<void> {
    const before = sending.get(id) ?? Promise.resolve()
    const run = before
      .catch(() => {})
      .then(() => {
        const now = all().find(item => item.id === id)
        return now && isUnsent(now) ? put(now) : undefined
      })
    sending.set(id, run)
    const done = () => {
      if (sending.get(id) === run) sending.delete(id)
    }
    run.then(done, done)
    return run
  }

  let retryIn = RETRY_MS
  let retry: ReturnType<typeof setTimeout> | null = null
  /** What the sends came to: saved only when the account has everything here. */
  function settleStatus(failed = false) {
    if (!failed) {
      if (waiting.size > 0 || sending.size > 0) return
      const unsent = all().filter(isUnsent)
      if (unsent.every(item => tooLarge.has(item.id)) && deletes.late().length === 0) {
        retryIn = RETRY_MS
        return setStatus(unsent.length ? 'tooLarge' : 'saved')
      }
    }
    const linkOnly =
      notLinked.size > 0 &&
      deletes.late().length === 0 &&
      all().every(item => !isUnsent(item) || notLinked.has(item.id) || tooLarge.has(item.id))
    setStatus(linkOnly ? 'notLinked' : 'failed')
    if (retry || accountId() === null) return
    retry = setTimeout(() => {
      retry = null
      void pull()
    }, retryIn)
    retryIn = Math.min(MAX_RETRY_MS, retryIn * 2)
  }
  const sent = () => settleStatus()
  const unsentNow = () => settleStatus(true)

  /** Deleted here while a pull was on its way, whose list may still name them. */
  const deletedMeanwhile = new Set<string>()

  async function remove(id: string): Promise<void> {
    const res = await ask(`${api}${id}/`, { method: 'DELETE', keepalive: true })
    if (!res.ok) throw new Error(`delete answered ${res.status}`)
    deletes.set(deletes.pending().filter(x => x !== id))
  }

  let pulling: Promise<void> | null = null
  /** Reads the account's list, merges it with this one, and sends what the account lacks. */
  function pull(): Promise<void> {
    pulling ??= readAccount().finally(() => {
      pulling = null
    })
    return pulling
  }

  async function readAccount(): Promise<void> {
    notLinked.clear()
    setStatus('syncing')
    deletedMeanwhile.clear()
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
      // A save answered while the list was on its way is newer than what the list says.
      const here = new Map(all().map(item => [item.id, item]))
      const theirs = answer[listName]
        .map(upgrade)
        .filter(item => !deletedMeanwhile.has(item.id))
        .map(item => {
          const mine = here.get(item.id)
          const base = mine && baseOf(mine)
          return base && base.updatedAt > item.updatedAt ? base : item
        })
      const toDelete = deletes.pending()
      const told = new Set(deletes.late())
      const plan = mergeLists(all(), theirs, answer.deleted, toDelete, both)
      replace(plan.list)
      const known = bases()
      const unsent = new Set(plan.send.map(item => item.id))
      setBases(
        Object.fromEntries(
          theirs
            .filter(x => unsent.has(x.id))
            .map(from => [from.id, { from, sent: known[from.id]?.sent ?? [] }])
        )
      )
      const has = new Map(theirs.map(item => [item.id, item.updatedAt]))
      setHolding({
        account,
        at: Object.fromEntries(plan.list.map(item => [item.id, has.get(item.id) ?? 0]))
      })
      const sends = await Promise.allSettled([
        ...plan.send.map(item => send(item.id)),
        ...plan.remove.filter(id => told.has(id)).map(remove)
      ])
      if (asked !== removals) return
      if (sends.some(result => result.status === 'rejected')) return unsentNow()
      // Those the account never had, or had deleted already, need no telling. One deleted since stays
      // until its own request has landed.
      const settled = new Set(toDelete.filter(id => told.has(id) && !deletedMeanwhile.has(id)))
      deletes.set(deletes.pending().filter(id => !settled.has(id)))
      settleStatus()
      await afterPull?.()
    } catch {
      unsentNow()
    }
  }

  function onChange(change: LocalChange<T>) {
    if (change.kind === 'delete') {
      clearTimeout(waiting.get(change.id))
      waiting.delete(change.id)
      deletedMeanwhile.add(change.id)
      // Remembered either way: signed out, it is sent at the next sign-in.
      const tellAccount = () => {
        if (signedIn()) remove(change.id).then(sent, unsentNow)
      }
      return deletes.add(change.id, tellAccount, change.hold)
    }
    const { id } = change.item
    const { was } = change
    if (was && holding()?.at[id] === was.updatedAt)
      setBases({ ...bases(), [id]: { from: was, sent: [] } })
    // The account's from now, sent or not: a lapse before it is sent must not pass it on.
    if (holding()?.at[id] === undefined) note(id, 0)
    if (!signedIn()) return
    clearTimeout(waiting.get(id))
    setStatus('syncing')
    waiting.set(
      id,
      setTimeout(() => {
        waiting.delete(id)
        send(id).then(sent, unsentNow)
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
      // One still running is the last account's.
      if (now !== null) void (pulling ?? Promise.resolve()).then(pull)
      else setStatus('local')
    }
    subscribeSession(onSession)
    if (was !== null) void pull()
    // Signed out in another tab, which removed the copy: this one's session is over too.
    window.addEventListener('storage', event => {
      if (event.key !== holdingKey || event.newValue !== null) return
      removals++
      stopWaiting()
      deletes.stopHolding()
      setBases({})
      // This tab's own notes on what is gone go with it.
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
      if (document.visibilityState === 'visible') refresh()
    })
    window.addEventListener('online', refresh)
    // Beside another window (Discord, say) this one is never hidden: focus is its return.
    let focused = Date.now()
    window.addEventListener('focus', () => {
      if (Date.now() - focused < FOCUS_MS) return
      focused = Date.now()
      refresh()
    })
  }

  function refresh() {
    if (signedIn() && waiting.size === 0) void pull()
  }

  function subscribe(listener: () => void) {
    start()
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  const kept: KeptHere = {
    unsaved: () => {
      const deleted = deletes.pending().length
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
      deletes.stopHolding()
      await pull()
      // What the pull could not send, or what followed it (artwork just uploaded).
      stopWaiting()
      await Promise.allSettled(unsavedItems().map(item => send(item.id)))
    },
    clear: () => removeCopy(all().map(item => item.id))
  }

  return {
    kept,
    refresh,
    isSaved: id => all().some(item => item.id === id && !isUnsent(item)),
    // A sign-in that ended leaves the account's copy here, and its deletes are sent at the next one.
    goesFromAccount: id => status !== 'local' || Boolean(holding()?.at[id]),
    letGo: deletes.letGo,
    takeBack: id => {
      if (!deletes.takeBack(id)) return false
      deletedMeanwhile.delete(id)
      return true
    },
    dropAnothers: async () => {
      const held = holding()
      if (held && signedIn() && held.account !== accountId()) await dropAnothers()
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
