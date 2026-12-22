/** Where the focus goes as the dice tray opens, rolls and closes. */
import { type RefObject, useEffect, useRef } from 'react'

/** `step`: a name for the step shown. */
export function useTrayFocus(open: boolean, step: string) {
  /** What had the focus before the tray opened: closing it goes back there. */
  const from = useRef<Element | null>(null)
  const tray = useRef<HTMLElement>(null)
  /** The tray's own Roll. */
  const go = useRef<HTMLButtonElement>(null)

  // The tray is where the player is now: its Roll is a press away, and Escape leaves it. Both
  // wait a frame, for the kit's buttons to settle and the floating Roll to show again.
  useEffect(() => {
    const now = document.activeElement
    // From one step to the next the button pressed is gone, and the focus with it.
    if (open && now !== document.body && !tray.current?.contains(now)) from.current = now
    const frame = requestAnimationFrame(() => {
      const ready = go.current?.disabled ? null : go.current
      if (open) (ready ?? tray.current)?.focus({ preventScroll: true })
      else if (from.current instanceof HTMLElement) {
        // Unless a choice in the tray has already sent it somewhere on the sheet.
        if (document.activeElement === document.body) from.current.focus({ preventScroll: true })
        from.current = null
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, step])

  // A new step reads from its top, however far down the last had been scrolled.
  useEffect(() => toTop(tray), [step])

  return { tray, go }
}

function toTop(tray: RefObject<HTMLElement | null>): void {
  tray.current?.querySelector('.dice-body')?.scrollTo({ top: 0 })
}

/** `rolled` and `after`: the result, and whatever else takes away the button just pressed. */
export function useResultFocus(
  tray: RefObject<HTMLElement | null>,
  rolled: unknown,
  after?: unknown
) {
  useEffect(() => toTop(tray), [rolled])
  // The button that rolled is gone with its roll: the focus stays in the tray, where Escape works.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) tray.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [rolled, after])
}
