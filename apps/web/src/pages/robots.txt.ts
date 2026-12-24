import type { APIRoute } from 'astro'

/** Where the sitemap is. Staging's pages say noindex themselves, so it may be read too. */
export const GET: APIRoute = ({ site }) =>
  new Response(
    `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap-index.xml', site).href}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  )
