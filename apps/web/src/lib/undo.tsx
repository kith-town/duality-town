/**
 * One line at the foot of the screen saying what was just deleted or marked,
 * with Undo. It outlives the view it was made in, so deleting an encounter can
 * be undone from the campaign's page. Each app shows it once (`<UndoHost>`).
 */
import { useSyncExternalStore } from 'react'
import { type Toast, UndoToast } from '../builder/UndoToast'

type Offer = Toast & { undo: () => void }

let now: Offer | null = null
let n = 0
const listeners = new Set<() => void>()
const put = (next: Offer | null) => {
  now = next
  for (const l of listeners) l()
}

/** Say what a change did, and how to take it back. A newer one replaces it. */
export const offerUndo = (text: string, undo: () => void, ms?: number) =>
  put({ text, undo, n: ++n, ...(ms ? { ms } : {}) })
/** The way back no longer fits: what it would put back has changed since. */
export const dropUndo = () => now && put(null)

/** Told of each new offer, for a toast of one's own that would stand under it. */
export function onOffer(told: () => void): () => void {
  const l = () => now && told()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function UndoHost() {
  const offer = useSyncExternalStore(
    l => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => now,
    () => null
  )
  return (
    <UndoToast
      toast={offer}
      onUndo={() => {
        put(null)
        offer?.undo()
      }}
      onClose={() => put(null)}
    />
  )
}

/** Put a deleted item back where it was, unless something with its id is there again. */
export function putBack<T extends { id: string }>(list: T[], item: T, at: number): T[] {
  return list.some(x => x.id === item.id) ? list : [...list.slice(0, at), item, ...list.slice(at)]
}
