/** The moment between pressing a roll and its result, the same for every roller on the site. */
import { rolling } from 'kithtown/ui/rolling'
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

/** How many rolls are in the air, on the whole page. */
let inTheAir = 0

// Until they land the page takes no other press: whatever it would change, the roll was made
// before it. Two are never held up: the stop sign, its question too, and what calls the roll off
// (`data-calls-off`, a question's Cancel; `part="close"`, the × the kit draws on a window).
if (typeof window !== 'undefined')
  window.addEventListener(
    'click',
    event => {
      if (inTheAir === 0) return
      const free = 'st-stop-sign, [data-calls-off], [part="close"]'
      if (event.composedPath().some(at => at instanceof Element && at.matches(free))) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true
  )

/**
 * A press that rolls dice: "Rolling…" stands over the button, then `land` throws them. Until then
 * nothing is spent or marked, so nothing gives the result away, and leaving (the tray closed, the
 * card gone) rolls nothing. `land` is the latest render's, since the sheet can change meanwhile.
 */
export function useRoll<A extends unknown[]>(land: (...args: A) => void): (...args: A) => void {
  const latest = useRef(land)
  latest.current = land
  /** The roll in the air, if this one has one. */
  const air = useRef<AbortController | null>(null)
  useEffect(() => () => air.current?.abort(), [])
  return (...args) => {
    if (air.current) return
    const throwing = new AbortController()
    air.current = throwing
    inTheAir += 1
    void rolling({ signal: throwing.signal }).then(() => {
      inTheAir -= 1
      air.current = null
      // At once, so another roll landing with this one starts from the sheet it leaves.
      if (!throwing.signal.aborted) flushSync(() => latest.current(...args))
    })
  }
}

/** Whether `run` would throw a die: a rest, a hit or a session may have none to throw. */
export function throwsDice(run: (die: () => number) => unknown): boolean {
  let thrown = false
  run(() => {
    thrown = true
    return 1
  })
  return thrown
}
