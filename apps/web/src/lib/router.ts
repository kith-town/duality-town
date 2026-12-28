/**
 * Path routing for the two apps, the Builder (`/build/…`) and Campaigns (`/campaigns/…`).
 *
 * Each app's views are real addresses (`/build/c/<id>/`, `/campaigns/g/<id>/`), not `#` routes,
 * so the address in the bar is the link to paste: a chat app reads the page's preview from it
 * (the Worker writes it, `src/server/appMeta.ts`) and anyone else who opens it gets the read-only
 * view. The Worker answers every address under an app with that app's one page, so a reload or a
 * pasted link opens the same view.
 *
 * Moving between views stays in the page: a click on a link into the same app, or `navigate`,
 * pushes the address without a load. An old `#/…` address is rewritten once to its path.
 */

import { changePage, pageDrawn } from 'kithtown/ui/page-change'

export const NAVIGATE = 'dt:navigate'

/** What a page wears until it is here (`Waiting`, builder/Halves.tsx, and the page's own ghosts). */
export const PAGE_WAITS = 'main [data-waiting-page]'

/** The app a path belongs to: its base, `/build/` or `/campaigns/`. */
export function appBase(pathname: string): string | null {
  const app = /^\/(build|campaigns)(?:\/|$)/.exec(pathname)?.[1]
  return app ? `/${app}/` : null
}

/**
 * The base of the app a request for `pathname` is answered with: every address inside an app is that
 * app's one page. Null for the bases themselves, files (a dot in the path) and everything else. Read
 * by the Worker and by the dev server (`server/devAppPages.ts`), so the two answer alike.
 */
export function pageForAddress(pathname: string): string | null {
  const base = appBase(pathname)
  if (!base || pathname.length <= base.length || pathname.includes('.')) return null
  return base
}

/** The route's parts after the app's base: `/build/c/abcd/level/` → `['c', 'abcd', 'level']`. */
export function routeParts(base: string, location: { pathname: string }): string[] {
  const path = location.pathname.startsWith(base) ? location.pathname.slice(base.length) : ''
  return path
    .split('/')
    .filter(Boolean)
    .map(part => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })
}

/** An old `#/c/abcd/level` address as its path, `/build/c/abcd/level/`, or null. */
export function legacyPath(base: string, hash: string): string | null {
  const rest = hash.replace(/^#\/?/, '')
  if (!hash.startsWith('#/')) return null
  return rest ? `${base}${rest.replace(/\/+$/, '')}/` : base
}

/** Settled once the last {@link navigate} is drawn. */
let drawing: Promise<void> = Promise.resolve()

/** Once the view last gone to is on the page: what looks for a part of it waits for this. */
export const viewDrawn = (): Promise<void> => drawing

/**
 * Go to `path` in this app without loading a page. The scroll stays where it is, as it did with `#`
 * routes: each view that wants the top (the builder's steps) scrolls there itself.
 */
export function navigate(path: string, replace = false): void {
  if (`${window.location.pathname}${window.location.search}` === path) return
  const from = window.location.pathname
  if (replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  const draw = async () => {
    window.dispatchEvent(new Event(NAVIGATE))
  }
  // The view left stays up until the next one is whole. A tab of the same view is just drawn, and
  // so is an address put in another's place: there is nothing of that one to keep up.
  drawing = replace || window.location.pathname === from ? draw() : changePage(draw, PAGE_WAITS)
}

let installed = false

/** Follow in-app links in the page, and rewrite an old `#/…` address. Called once per app. */
function install(base: string) {
  if (installed) return
  installed = true
  // Come to from another page of the site: that page was held over this one's ghosts.
  pageDrawn(PAGE_WAITS)
  const legacy = legacyPath(base, window.location.hash)
  if (legacy) window.history.replaceState(null, '', legacy)
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const a = (event.target as Element | null)?.closest?.('a')
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
    const url = new URL(a.href, window.location.href)
    if (url.origin !== window.location.origin || !url.pathname.startsWith(base)) return
    if (url.hash && url.pathname === window.location.pathname) return
    event.preventDefault()
    navigate(`${url.pathname}${url.search}`)
  })
}

/** For `useSyncExternalStore`: a change of address, by a link, `navigate` or the back button. */
export function subscribeRoute(base: string, listener: () => void): () => void {
  install(base)
  window.addEventListener('popstate', listener)
  window.addEventListener(NAVIGATE, listener)
  return () => {
    window.removeEventListener('popstate', listener)
    window.removeEventListener(NAVIGATE, listener)
  }
}
