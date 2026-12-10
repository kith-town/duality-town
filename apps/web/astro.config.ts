/**
 * One build, as in SU-SRD (ADR-001): Astro pre-renders the SRD reference pages
 * and, through the Cloudflare adapter, builds the Worker that will serve the
 * app routes (`/build`, `/campaign`, `/api`) later. `dist/client` is served as
 * Workers Static Assets; the Worker runs only for a miss and for its routes.
 *
 * `@srdtown/astro` adds the link-preview images, the sitemap and the build's
 * refusals (dead links, page heads, the home page).
 */
import cloudflare from '@astrojs/cloudflare'
import react from '@astrojs/react'
import srdtown from '@srdtown/astro'
import { defineConfig } from 'astro/config'
import { COLLECTIONS } from 'daggerheart-reference'
import { GAME } from 'daggerheart-reference/game'
import { previews } from './src/og/previews'
import { renderPreview } from './src/og/render'

/** Unversioned reference pages (`/classes/bard/`) alias the versioned ones; only those go in the sitemap. */
const ALIASES = [...Object.keys(COLLECTIONS), 'rules'].map((name) => `/${name}/*`)

export default defineConfig({
  site: GAME.site,
  output: 'static',
  trailingSlash: 'always',
  // Pages prerender under Node, not workerd: the kit's elements (@srdtown/ui)
  // render on the server with @lit-labs/ssr, whose DOM shim is Node's.
  adapter: cloudflare({ prerenderEnvironment: 'node' }),
  integrations: [
    react(),
    srdtown({
      game: GAME,
      // The dataset API is the site's own (`src/pages/api/v1/`); no info.json or llms.txt yet.
      info: false,
      previews: { list: previews, render: renderPreview },
      sitemap: { exclude: [...ALIASES, '/embed/*'] },
    }),
  ],
})
