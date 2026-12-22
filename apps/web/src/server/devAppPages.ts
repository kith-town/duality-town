/**
 * `astro dev` runs without the Worker (`src/worker.ts`), so it has no route for an address inside an
 * app (`/build/c/<id>/`, `/campaigns/g/<id>/`) and a reload there would be a 404. This integration
 * answers those reads with the app's own page, as the Worker does, less the rewritten preview tags.
 * An address without its last slash still gets Astro's own trailing-slash notice.
 */
import type { AstroIntegration } from 'astro'
import { pageForAddress } from '../lib/router'

/** The request's address with the app's page in place of an address inside the app; its query is kept. */
export function devAppUrl(method: string | undefined, url: string): string {
  if (method !== 'GET' && method !== 'HEAD') return url
  const query = url.indexOf('?')
  const pathname = query === -1 ? url : url.slice(0, query)
  const page = pageForAddress(pathname)
  return page ? `${page}${url.slice(pathname.length)}` : url
}

export function devAppPages(): AstroIntegration {
  return {
    name: 'dev-app-pages',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, _res, next) => {
          if (req.url) req.url = devAppUrl(req.method, req.url)
          next()
        })
      }
    }
  }
}
