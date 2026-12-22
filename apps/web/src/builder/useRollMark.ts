/** Whether what the last roll marked on the sheet still stands, and whether Undo would take it back next. */
import { useEffect, useState } from 'react'

/** Set beside a mark: its depth is known once the sheet has taken it. */
const JUST_NOW = Number.POSITIVE_INFINITY
const TAKEN_BACK = -1

/** `depth` counts the sheet's marks less those undone (`useMarks.ts`). */
export function useRollMark(depth: number) {
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    if (at === null || at === TAKEN_BACK) return
    if (at === JUST_NOW) setAt(depth)
    else if (depth < at) setAt(TAKEN_BACK)
  }, [depth, at])
  return {
    undone: at === TAKEN_BACK || (at !== null && at !== JUST_NOW && depth < at),
    /** Nothing has been marked since. */
    newest: at === depth,
    /** Call it beside the mark; false when the roll marked nothing. */
    made: (yes: boolean) => setAt(yes ? JUST_NOW : null)
  }
}
