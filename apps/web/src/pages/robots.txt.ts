import type { APIRoute } from 'astro'
import { robotsTxt } from 'kithtown/api'

/**
 * Open to search engines, closed to AI training (Jrvs, Dec 27), and where the sitemap is.
 * Staging's pages and the sign-in pages say noindex themselves, which a crawler has to read
 * them to see, so neither is closed here.
 */
export const GET: APIRoute = ({ site }) =>
  new Response(
    robotsTxt({ sitemap: new URL('/sitemap-index.xml', site).href, closed: ['/auth/'] }),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  )
