/**
 * One build, as in SU-SRD (ADR-001): Astro pre-renders the SRD reference pages
 * and, through the Cloudflare adapter, builds the Worker that will serve the
 * app routes (`/build`, `/campaign`, `/api`) later. `dist/client` is served as
 * Workers Static Assets; the Worker runs only for a miss and for its routes.
 */
import cloudflare from '@astrojs/cloudflare'
import react from '@astrojs/react'
import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'
import { COLLECTIONS } from 'daggerheart-reference'
import ogImages from './src/og/integration'

/** Unversioned reference pages (`/classes/bard/`) alias the versioned ones; only those go in the sitemap. */
const ALIAS = new RegExp(`^/(${[...Object.keys(COLLECTIONS), 'rules'].join('|')})/`)

export default defineConfig({
  site: 'https://duality.town',
  output: 'static',
  trailingSlash: 'always',
  // Pages prerender under Node, not workerd: the kit's elements (@srdtown/ui)
  // render on the server with @lit-labs/ssr, whose DOM shim is Node's.
  adapter: cloudflare({ prerenderEnvironment: 'node' }),
  integrations: [
    react(),
    ogImages(),
    sitemap({
      filter: (page) => {
        const { pathname } = new URL(page)
        return !ALIAS.test(pathname) && pathname !== '/offline/' && !pathname.startsWith('/embed/')
      },
    }),
  ],
})
