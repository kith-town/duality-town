/**
 * The text of `/sw.js`: the worker function and the routing function as source, called with this
 * build's settings. Written this way so the worker is type-checked and tested as TypeScript with
 * no second bundle: `Function.prototype.toString` gives the compiled JavaScript of each.
 */
import { strategyFor } from './routes'
import { serviceWorker, type WorkerConfig } from './worker'

/**
 * Fetched when the worker installs, so these open offline from the first visit on: the home
 * page with its domain icons, the rules index, search, the offline page, the two local-first
 * tools, and what the browser needs to install the app. The hashed files those pages need are found by the worker from the pages themselves.
 */
const DOMAINS = [
  'arcana',
  'blade',
  'bone',
  'codex',
  'dread',
  'grace',
  'midnight',
  'sage',
  'splendor',
  'valor',
]

export const SHELL = [
  '/',
  '/offline/',
  '/build/',
  '/campaigns/',
  '/rules/',
  '/search.json',
  ...DOMAINS.map((domain) => `/domains/${domain}.png`),
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
]

export function workerConfig(version: string): WorkerConfig {
  return {
    version,
    shell: SHELL,
    offline: '/offline/',
    maxPages: 400,
    maxAssets: 250,
    maxData: 150,
    pageTimeout: 4000,
    installTimeout: 15000,
  }
}

export function workerSource(version: string): string {
  return [
    `// duality.town service worker, build ${version}. Source: apps/web/src/pwa/.`,
    `(${serviceWorker.toString()})(`,
    `  self,`,
    `  ${JSON.stringify(workerConfig(version))},`,
    `  ${strategyFor.toString()},`,
    `)`,
    '',
  ].join('\n')
}
