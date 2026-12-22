/** Where the focus goes as the dice tray opens, rolls and closes. */
import { useEffect, useRef } from 'react'

export function useTrayFocus(open: boolean, asks: number, rolled: unknown, damage: unknown) {
  /** What had the focus before the tray opened: closing it goes back there. */
  const from = useRef<Element | null>(null)
  const tray = useRef<HTMLElement>(null)
  /** The tray's own Roll. */
  const go = useRef<HTMLButtonElement>(null)

  // The tray is where the player is now: its Roll is a press away, and Escape leaves it. Both
  // wait a frame, for the kit's buttons to settle and the floating Roll to show again.
  useEffect(() => {
    if (open && !tray.current?.contains(document.activeElement))
      from.current = document.activeElement
    const frame = requestAnimationFrame(() => {
      if (open) (go.current ?? tray.current)?.focus({ preventScroll: true })
      else if (from.current instanceof HTMLElement) {
        from.current.focus({ preventScroll: true })
        from.current = null
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, asks])

  // A new result reads from its top, however far down the choices had been scrolled.
  useEffect(() => {
    tray.current?.querySelector('.dice-body')?.scrollTo({ top: 0 })
  }, [rolled])

  // The button that rolled is gone with its roll: the focus stays in the tray, where Escape works.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) tray.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [rolled, damage])

  return { tray, go }
}
