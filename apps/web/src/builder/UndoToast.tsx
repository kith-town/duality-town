import { backTo, markPlace, type Place } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { say } from 'kithtown/ui/say'
import { type MouseEvent, useEffect, useRef, useState } from 'react'
import { Afloat } from '../lib/Afloat'
import { sayAfter } from '../lib/sayAfter'

/** How long a toast stays when nobody is pointing at it or tabbed into it. */
export const TOAST_MS = 10_000

export type Toast = {
  text: string
  /** A new number for each change, so the same words twice still restart the clock. */
  n: number
  /** How long it stays, where not as long as any other: `Infinity`, until the next change. */
  ms?: number
}

/**
 * A line at the foot of the screen saying what a change did, with Undo.
 * It goes after a few seconds, but waits while the pointer or focus is on it.
 */
export function UndoToast({
  toast,
  onUndo,
  onClose
}: {
  toast: Toast | null
  onUndo: () => void
  onClose: () => void
}) {
  const [held, setHeld] = useState(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!toast || held || toast.ms === Number.POSITIVE_INFINITY) return
    const t = window.setTimeout(() => close.current(), toast.ms ?? TOAST_MS)
    return () => window.clearTimeout(t)
  }, [toast, held])
  // Said on the page's one line for a screen reader.
  useEffect(() => {
    if (toast) say(toast.text)
  }, [toast?.n])
  // A fresh toast starts its own clock, even if the last one was being held.
  useEffect(() => setHeld(false), [toast?.n])
  /** What was pressed to raise it, for the keyboard to go back to. */
  const raised = useRef<Place>([])
  useEffect(() => {
    if (toast?.n === undefined) return
    return markPlace(place => {
      if (!place[0]?.closest('.undo-toast')) raised.current = place
    })
  }, [toast?.n])
  const press = (does: () => void) => (e: MouseEvent) => {
    does()
    backTo(raised.current, e)
  }

  const undone = () => {
    onUndo()
    sayAfter('Undone')
  }

  return (
    <Afloat>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only waits while it is pointed at */}
      <div
        className={toast ? 'undo-toast' : 'undo-toast empty'}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        {toast && (
          <>
            <span className="undo-toast-text" key={toast.n}>
              {toast.text}
            </span>
            <Button native size="sm">
              <button type="button" className="mini" onClick={press(undone)}>
                Undo
              </button>
            </Button>
            <Button native>
              <button
                type="button"
                className="undo-toast-x"
                aria-label="Dismiss"
                onClick={press(onClose)}
              >
                ×
              </button>
            </Button>
          </>
        )}
      </div>
    </Afloat>
  )
}
