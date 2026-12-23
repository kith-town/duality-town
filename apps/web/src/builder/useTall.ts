import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Writes an element's height on it as `--tall`: one taller than the window then sticks by its foot, not its head. */
export function useTall<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const watch = new ResizeObserver(() => el.style.setProperty('--tall', `${el.offsetHeight}px`))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return ref
}

/** Whether an element has scrolled away over the top of the window, and `by` more pixels with it. */
export function usePassed(ref: RefObject<HTMLElement | null>, by: number): boolean {
  const [passed, setPassed] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const watch = new IntersectionObserver(
      ([at]) => {
        if (at) setPassed(!at.isIntersecting && at.boundingClientRect.bottom <= 0)
      },
      { rootMargin: `${by}px 0px 0px` }
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref, by])
  return passed
}
