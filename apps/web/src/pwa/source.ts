/**
 * The text of `/sw.js`: the kit's worker (`kithtown/astro/sw`) with Duality Town's routing and this
 * build's settings.
 */
import { serviceWorkerSource, type WorkerConfig } from 'kithtown/astro/sw'
import { strategyFor } from './routes'

/**
 * Fetched when the worker installs, so these open offline from the first visit on: the home
 * page with its domain icons, the rules index, search, the offline page, the two local-first
 * tools, and what the browser needs to install the app. The hashed files those pages need are found by the worker from the pages themselves.
 */
const DOMAINS = [
  'arcana',
  'blade',
  'blood',
  'bone',
  'codex',
  'dread',
  'grace',
  'midnight',
  'sage',
  'splendor',
  'valor'
]

export const SHELL = [
  '/',
  '/offline/',
  '/build/',
  '/campaigns/',
  '/rules/',
  '/search.json',
  ...DOMAINS.map(domain => `/domains/${domain}.png`),
  '/manifest.webmanifest',
  '/favicon.svg',
  '/logo.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png'
]

export function workerConfig(version: string): WorkerConfig {
  return {
    prefix: 'dt',
    version,
    shell: SHELL,
    // The two apps are one page each: offline, any address under one opens its page.
    apps: ['/build/', '/campaigns/'],
    offline: '/offline/',
    maxPages: 400,
    maxAssets: 250,
    maxData: 150,
    pageTimeout: 4000,
    installTimeout: 15000
  }
}

export function workerSource(version: string): string {
  return serviceWorkerSource({ site: 'duality.town', config: workerConfig(version), strategyFor })
}
