import { type RefObject, useEffect } from 'react'
import { useMedia } from '../lib/useMedia'

/** What still answers while a tray lies over the page: the bar at the foot, the pause, and what is said aloud. */
const STAYS =
  '#afloat, st-stop-sign, .stop-notice, dialog, [data-st-say], [role="status"], [aria-live]'

/** On a phone an open tray covers most of the page: the rest of it waits, for the keyboard and a screen reader too. */
export function useAlone(tray: RefObject<HTMLElement | null>, open: boolean): void {
  const phone = useMedia('(max-width: 46rem)')
  useEffect(() => {
    if (!open || !phone) return
    const waits: Element[] = []
    /** All of `x` waits, but for what stays inside it. */
    const wait = (x: Element) => {
      if (x.hasAttribute('inert') || x.matches(STAYS)) return
      if (x.querySelector(STAYS)) for (const part of x.children) wait(part)
      else waits.push(x)
    }
    for (let at: Element | null = tray.current; at && at !== document.body; at = at.parentElement)
      for (const other of at.parentElement?.children ?? []) if (other !== at) wait(other)
    for (const x of waits) x.setAttribute('inert', '')
    return () => {
      for (const x of waits) x.removeAttribute('inert')
    }
  }, [tray, open, phone])
}
