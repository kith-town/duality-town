export type Synced = { id: string; updatedAt: number }

/**
 * What a merge of this device's list with the account's decides.
 * Exported for the tests: no network, no storage.
 */
export function mergeLists<T extends Synced>(
  local: T[],
  server: T[],
  deleted: string[],
  locallyDeleted: string[],
  /** Both sides' edits of one item together, when this device knows what they started from. */
  both: (local: T, server: T) => T | null = () => null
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
    const merged = s && !dropped.has(l.id) ? both(l, s) : null
    if (merged) {
      byId.set(l.id, merged)
      if (merged !== s) send.push(merged)
      continue
    }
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

/** Whether two copies hold the same work, whenever each was saved. */
export const same = <T extends Synced>(a: T, b: T): boolean =>
  JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 })
