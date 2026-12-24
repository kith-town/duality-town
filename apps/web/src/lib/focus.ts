/**
 * Where the keyboard goes when the control it pressed is no longer there: a row taken away, a
 * message closed, a page changed in place. Left alone, the browser drops it at the top of the page.
 */
import { type MouseEvent, useEffect } from 'react'
import { NAVIGATE } from './router'

const isLost = () => !document.activeElement || document.activeElement === document.body

/** Once what changed is drawn: a kit button takes a frame more to settle. */
const drawn = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then))

/** Focus on words that are not a control: a heading, for want of anything to press. */
function focusWords(el: HTMLElement | null | undefined) {
  if (!el) return
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1
  el.focus({ preventScroll: true })
}

const focusPage = () =>
  drawn(() => isLost() && focusWords(document.querySelector<HTMLElement>('main h1')))

/** In an app whose pages change in place: what was pressed is gone with its page, so the next one's name has the focus. */
export function useFocusOnMove() {
  useEffect(() => {
    window.addEventListener(NAVIGATE, focusPage)
    window.addEventListener('popstate', focusPage)
    return () => {
      window.removeEventListener(NAVIGATE, focusPage)
      window.removeEventListener('popstate', focusPage)
    }
  }, [])
}

/**
 * Before `from` goes with its row: the focus moves to the row that comes into its place, on the
 * control `inRow` names, or to the heading over the list once that is empty.
 */
export function keepPlace(from: Element | null, inRow = 'button, a[href]') {
  const row = from?.closest('li, article')
  const list = row?.parentElement
  if (!row || !list) return
  const at = [...list.children].indexOf(row)
  const part = list.closest('section, .pane-body')
  drawn(() => {
    if (!isLost()) return
    const rows = list.isConnected ? [...list.children] : []
    const next = (rows[at] ?? rows.at(-1))?.querySelector<HTMLElement>(inRow)
    if (next) next.focus()
    else focusWords(part?.querySelector<HTMLElement>('h1, h2, h3'))
  })
}

/** What has the focus now, once drawn, to give it back later. */
export function markPlace(keep: (el: HTMLElement | null) => void): () => void {
  let live = true
  drawn(() => {
    if (live) keep(isLost() ? null : (document.activeElement as HTMLElement))
  })
  return () => {
    live = false
  }
}

/** Back to where the keyboard was. The mouse and a finger (a press with a `detail`) need no such thing. */
export function backTo(el: HTMLElement | null, press: MouseEvent) {
  if (press.detail !== 0) return
  drawn(() => {
    if (!isLost()) return
    if (el?.isConnected) el.focus()
    if (isLost()) focusWords(document.querySelector<HTMLElement>('main h1'))
  })
}

/**
 * A button with nothing left to do keeps the focus that pressed it there: it says it is off, and
 * does nothing, where `disabled` would drop the keyboard's place.
 */
export const pressable = (off: boolean, press: () => void) => ({
  'aria-disabled': off || undefined,
  onClick: () => {
    if (!off) press()
  }
})
