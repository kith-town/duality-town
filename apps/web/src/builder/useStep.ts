/**
 * Moving between the steps of the wizard, or of a level up. The next one starts at its top: on a
 * phone, under the row of steps, which slides to keep it in view.
 */
import { type RefObject, useEffect, useRef, useState } from 'react'

/** The page's width where the halves stack (styles/halves.css). */
export const NARROW = '(max-width: 60rem)'

/** True once the player has moved on from the step they came in on: a new step then takes the focus. */
export function useStep(
  steps: RefObject<HTMLElement | null>,
  step: string,
  /** On a phone too, a step starts from the page's own top. */
  whole = false
): boolean {
  const [moved, setMoved] = useState(false)
  const last = useRef(step)
  useEffect(() => {
    const row = steps.current
    const el = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && el && row.scrollWidth > row.clientWidth)
      row.scrollLeft = el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2
    if (last.current === step) return
    last.current = step
    setMoved(true)
    const top = !whole && window.matchMedia(NARROW).matches ? row : row?.closest('.halves')
    if (top && top.getBoundingClientRect().top < 0)
      top.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [steps, step, whole])
  return moved
}
