/**
 * The browser tab's name, `<page or name> · Duality.town` on every page. A page of the reference has
 * it from `Base.astro`; the two apps, whose views change in place, say it from here as they change.
 */
import { useEffect } from 'react'

const SITE = 'Duality.town'

export const pageTitle = (name: string): string => `${name} · ${SITE}`

/** Names the tab while a view shows; undefined leaves the name it was served with. */
export function usePageTitle(name: string | undefined): void {
  useEffect(() => {
    if (name) document.title = pageTitle(name)
  }, [name])
}
