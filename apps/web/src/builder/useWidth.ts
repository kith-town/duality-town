/** How much room an element has: its width in rem, kept up to date. */
import { useCallback, useState } from 'react'

export function useWidth(): [
  ref: (el: HTMLElement | null) => (() => void) | undefined,
  rem: number
] {
  const [rem, setRem] = useState(0)
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const measure = () => {
      const { width } = el.getBoundingClientRect()
      // Off the Sheet page it is there for paper only, with no width to speak of.
      if (width)
        setRem(width / Number.parseFloat(getComputedStyle(document.documentElement).fontSize))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, rem]
}
