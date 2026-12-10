/**
 * What the service worker does with a request, decided from its URL alone.
 *
 * `strategyFor` is written into the worker as source (`source.ts`), so it must stay
 * self-contained: no imports and nothing from this module's scope.
 */

/**
 * - `bypass`: the worker does not answer; the browser makes the request as if there were no worker.
 * - `page`: an HTML navigation. The network first; offline, the copy last seen, then `/offline/`.
 * - `immutable`: a file whose name carries its hash (`/_astro/`). The cache first.
 * - `refresh`: the cached copy at once, replaced from the network in the background.
 */
export type Strategy = 'bypass' | 'page' | 'immutable' | 'refresh'

export interface RoutedRequest {
  url: string
  method: string
  /** `Request.mode`: `navigate` for a page load. */
  mode?: string
}

export function strategyFor(request: RoutedRequest, origin: string): Strategy {
  if (request.method !== 'GET') return 'bypass'
  let path: string
  try {
    const url = new URL(request.url)
    if (url.origin !== origin) return 'bypass'
    // Decoded and lower-cased so `/%61uth/` and `/Auth/` are treated as `/auth/` is.
    path = decodeURIComponent(url.pathname).toLowerCase()
    // An address that does not name one plain path, or carries a query, is left to the browser:
    // the caches hold one copy of each file.
    if (/\/\/|\.\.|\\/.test(path)) return 'bypass'
    if (url.search && request.mode !== 'navigate') return 'bypass'
  } catch {
    return 'bypass'
  }
  const navigate = request.mode === 'navigate'

  // Signed-in routes are never read from or written to a cache.
  if (path === '/auth' || path.startsWith('/auth/')) return 'bypass'
  // Links people paste: the Worker reads each one every time (`server/linkPage.ts`): campaign
  // invites, characters' sheets and campaigns' tables.
  if (/^\/(join|c|t)(\/|$)/.test(path)) return 'bypass'
  if (path === '/api' || path.startsWith('/api/')) {
    // Only the public dataset's shape is kept: `.json` files. A new signed-in route is bypassed
    // unasked unless its address ends in `.json`; such a route must be named on the next line.
    if (/^\/api\/(characters|campaigns|portraits|tables)\b/.test(path)) return 'bypass'
    if (path === '/api/') return navigate ? 'page' : 'bypass'
    return /^\/api\/v1\/.+\.json$/.test(path) || /^\/api\/[^/]+\.json$/.test(path)
      ? 'refresh'
      : 'bypass'
  }
  // The worker's own script is the browser's to fetch.
  if (path === '/sw.js') return 'bypass'

  if (path.startsWith('/_astro/')) return 'immutable'
  if (
    path === '/search.json' ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.svg' ||
    path === '/apple-touch-icon.png' ||
    /^\/icons\/[^/]+\.png$/.test(path) ||
    /^\/domains\/[^/]+\.png$/.test(path)
  )
    return 'refresh'
  return navigate ? 'page' : 'bypass'
}
