/** The address of one of the two apps (`router.ts`) as the view it opens, read again as it changes. */
import { useSyncExternalStore } from 'react'
import { routeParts, subscribeRoute } from './router'

export function routeHook<Route>(
  base: string,
  parse: (parts: string[], search: string) => Route,
  /** What it opens on, before there is an address to read. */
  first: Route
): () => Route {
  let lastAddress = ''
  let last = first
  const subscribe = (listener: () => void) => subscribeRoute(base, listener)
  const current = () => {
    const { pathname, search } = window.location
    if (pathname + search !== lastAddress) {
      lastAddress = pathname + search
      last = parse(routeParts(base, window.location), search)
    }
    return last
  }
  return () => useSyncExternalStore(subscribe, current, () => last)
}
