/**
 * The browser tab's name, `<page or name> · Duality.town` on every page. A page of the reference has
 * it from `Base.astro`; the two apps, whose views change in place, say it from here as they change.
 */
import { useEffect } from 'react'

const SITE = 'Duality.town'

export const pageTitle = (name: string): string => `${name} · ${SITE}`

/**
 * Names the tab while a view shows, what is only this page's first: "Gear · Pell Lanterly". With
 * nothing to say yet, the name it was served with stays.
 */
export function usePageTitle(...names: (string | undefined | false)[]): void {
  const name = names.filter(Boolean).join(' · ')
  useEffect(() => {
    if (name) document.title = pageTitle(name)
  }, [name])
}
