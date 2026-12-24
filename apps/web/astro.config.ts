/**
 * One build, as in SU-SRD (ADR-001): Astro pre-renders the SRD reference pages
 * and, through the Cloudflare adapter, builds the Worker that will serve the
 * app routes (`/build`, `/campaign`, `/api`) later. `.cloudflare/output` holds both:
 * the pages are Workers Static Assets; the Worker runs only for a miss and for its routes.
 *
 * `kithtown/astro` adds `/api/info.json`, `/llms.txt`, the link-preview images, the sitemap and
 * the build's refusals (dead links, page heads, the home page).
 */
import cloudflare from '@astrojs/cloudflare'
import react from '@astrojs/react'
import { defineConfig } from 'astro/config'
import { COLLECTIONS } from 'daggerheart-reference'
import { VERSION } from 'daggerheart-reference/api'
import { GAME } from 'daggerheart-reference/game'
import { datasetPath } from 'kithtown/api'
import kithtown from 'kithtown/astro'
import { llms } from './src/llms'
import { previews } from './src/og/previews'
import { renderPreview } from './src/og/render'
import { devAppPages } from './src/server/devAppPages'

/** Unversioned reference pages (`/classes/bard/`) alias the versioned ones; only those go in the sitemap. */
const ALIASES = [...Object.keys(COLLECTIONS), 'rules'].map(name => `/${name}/*`)

/** A staging build's own address and the Kith.town it talks to (tools/workers-builds.ts). */
const { PUBLIC_SITE_ORIGIN, KITH_ORIGIN } = process.env

export default defineConfig({
  site: PUBLIC_SITE_ORIGIN || GAME.site,
  output: 'static',
  trailingSlash: 'always',
  // Pages prerender under Node, not workerd: the kit's elements (kithtown/ui)
  // render on the server with @lit-labs/ssr, whose DOM shim is Node's.
  // Images ship as they are built: passthrough keeps the adapter from binding
  // Cloudflare Images, so nothing is ever resized on request.
  adapter: cloudflare({ prerenderEnvironment: 'node', imageService: 'passthrough' }),
  // `astro dev` pre-bundles every dependency it finds under src/, tests and
  // the build-only preview renderer included. Two of those can't bundle: the
  // kit's test database (bun:sqlite) and resvg's native binary, so leave them out.
  vite: {
    // Read by `KITH_SITE` (kithtown/kith/core), in the pages' scripts and the Worker.
    define: KITH_ORIGIN ? { KITH_ORIGIN: JSON.stringify(KITH_ORIGIN) } : {},
    optimizeDeps: {
      exclude: ['kithtown/worker/d1/testing', 'kithtown/astro/og', '@resvg/resvg-js']
    }
  },
  integrations: [
    react(),
    // Reloading a sheet or a campaign on the dev server opens its app's page, as the Worker does.
    devAppPages(),
    kithtown({
      game: GAME,
      // The dataset API's files are the site's own pages (`src/pages/api/v1/`), on `kithtown/api`.
      info: { name: 'Duality.town', api: { version: VERSION, path: datasetPath(VERSION) } },
      llms,
      previews: { list: previews, render: renderPreview },
      // Aliases name another page as theirs, and the account pages say noindex.
      sitemap: {
        exclude: [...ALIASES, '/embed/*', '/account', '/sign-in', '/sign-up', '/reset-password']
      },
      // The Kith Framework's baseline response headers, in front of public/_headers.
      headers: true,
      // Every inline script the pages run, named by hash in _headers' script-src: the policy
      // needs no 'unsafe-inline'.
      csp: { hashInlineScripts: true },
      // The build must carry its 404 page (404.html), the file a miss is answered with.
      refuse: { notFound: true }
    })
  ]
})
