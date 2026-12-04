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

export default defineConfig({
  site: 'https://daggerheart.town',
  output: 'static',
  trailingSlash: 'always',
  adapter: cloudflare(),
  integrations: [react(), sitemap()],
})
