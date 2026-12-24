import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { keepTall } from '../lib/tall'

/** Keeps an element's height on it as `--tall` (lib/tall.ts). */
export function useTall<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  useLayoutEffect(() => (ref.current ? keepTall(ref.current) : undefined), [])
  return ref
}

/** Whether an element has scrolled away over the top of the window, and `by` more pixels with it: fewer, where `by` is under 0. */
export function usePassed(ref: RefObject<HTMLElement | null>, by: number): boolean {
  const [passed, setPassed] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const watch = new IntersectionObserver(
      ([at]) => {
        if (at) setPassed(!at.isIntersecting && at.boundingClientRect.bottom <= Math.max(0, -by))
      },
      { rootMargin: `${by}px 0px 0px` }
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref, by])
  return passed
}
