/**
 * What one list (`sync.ts`) deleted on this device that the account has not been told about: kept
 * in the browser, as it may wait there for a sign-in. A delete the screen still offers to undo is
 * held a while first, since the account never takes a deleted id again.
 */
export function createDeletes(key: string) {
  function pending(): string[] {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }
  function set(ids: string[]) {
    try {
      if (ids.length) localStorage.setItem(key, JSON.stringify(ids))
      else localStorage.removeItem(key)
    } catch {
      // Storage is blocked: the delete is sent now or not at all.
    }
  }

  const held = new Map<string, ReturnType<typeof setTimeout>>()
  function letGo(id: string) {
    clearTimeout(held.get(id))
    held.delete(id)
  }

  return {
    pending,
    set,
    /** Those the account should have been told of by now. */
    late: () => pending().filter(id => !held.has(id)),
    /** Remembers a delete, and tells the account: now, or once it can't be undone any more. */
    add(id: string, tell: () => void, holdMs = 0) {
      set([...new Set([...pending(), id])])
      letGo(id)
      if (!holdMs) return tell()
      const over = () => {
        held.delete(id)
        tell()
      }
      held.set(id, setTimeout(over, holdMs))
    },
    /** Takes a delete back, unless the account may have been told. */
    takeBack(id: string): boolean {
      const waits = held.has(id) && pending().includes(id)
      letGo(id)
      if (waits) set(pending().filter(x => x !== id))
      return waits
    },
    /** Nothing can be undone any more: what is pending goes with the next send. */
    stopHolding() {
      for (const id of [...held.keys()]) letGo(id)
    }
  }
}
