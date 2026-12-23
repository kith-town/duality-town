/**
 * Which entry of a wizard page's list is open, read in full in place of the
 * list. It is kept in this page's history entry, so the browser's Back closes
 * it as "Back to the list" does, and a reload opens it again.
 */
import { useEffect, useRef, useState } from 'react'

const KEY = 'dtPeek'
const held = (): string | null => {
  const id = (window.history.state as Record<string, unknown> | null)?.[KEY]
  return typeof id === 'string' ? id : null
}

/** The focus still to be given: the last one asked for has it. */
let asked = 0

/**
 * Focus once drawn: a kit button takes a moment to place the button inside it, and has no focus
 * before. A reader who has moved on in that moment, to press what just came up, keeps their place.
 */
export const focusSoon = (el: HTMLElement | null | undefined) => {
  if (!el) return
  const from = document.activeElement
  cancelAnimationFrame(asked)
  asked = requestAnimationFrame(() => {
    const at = document.activeElement
    if (at === from || at === document.body) el.focus({ preventScroll: true })
  })
}

export function usePeek() {
  const [peek, setPeek] = useState<string | null>(held)
  /** Where the list was scrolled to when an entry opened, to come back to. */
  const from = useRef({ id: '', el: 0, win: 0 })
  useEffect(() => {
    const follow = () => setPeek(held())
    window.addEventListener('popstate', follow)
    return () => window.removeEventListener('popstate', follow)
  }, [])
  return {
    peek,
    from,
    now(id: string | null) {
      // Closed by going back to the list's own history entry; `follow` then shows it.
      if (!id) return held() ? window.history.back() : setPeek(null)
      if (peek) window.history.replaceState({ [KEY]: id }, '')
      else {
        from.current = {
          id,
          el: document.querySelector('.wz-scroll')?.scrollTop ?? 0,
          win: window.scrollY
        }
        window.history.pushState({ [KEY]: id }, '')
      }
      setPeek(id)
    }
  }
}
export type Peek = ReturnType<typeof usePeek>
