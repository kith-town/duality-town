/** The kit's `kithtown/ui/focus`, for the apps' own router. */
import { focusPage } from 'kithtown/ui/focus'
import { useEffect } from 'react'
import { NAVIGATE } from './router'

/** An address the page settles by itself, before anybody has pressed anything, moves no focus. */
const toPage = () => {
  if (navigator.userActivation?.hasBeenActive !== false) focusPage()
}

/** In an app whose pages change in place: what was pressed is gone with its page, so the next one's name has the focus. */
export function useFocusOnMove() {
  useEffect(() => {
    window.addEventListener(NAVIGATE, toPage)
    window.addEventListener('popstate', toPage)
    return () => {
      window.removeEventListener(NAVIGATE, toPage)
      window.removeEventListener('popstate', toPage)
    }
  }, [])
}
