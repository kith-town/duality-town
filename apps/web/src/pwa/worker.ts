/**
 * The service worker, as one function that `source.ts` writes into `/sw.js`.
 *
 * It is stringified, so it must stay self-contained: no imports, and nothing from this module's
 * scope but types. Everything it touches comes in as an argument, which is also how the tests
 * run it against a fake scope.
 *
 * What it keeps, and why a deploy is never hidden by it:
 * - Pages are fetched from the network first; a cached page is only ever the answer when the
 *   network fails. So the worker cannot hold anyone on old HTML.
 * - The shell (`config.shell`) is fetched again by every build's worker, into a cache named for
 *   that build; the caches of earlier builds are deleted on activate.
 * - Pages opened, hashed files and data are kept across builds in caches of their own, because a
 *   page seen last week should still open offline after a deploy, with the hashed files it names
 *   (which the server no longer has). They are bounded by count, oldest out first.
 */
import type { RoutedRequest, Strategy } from './routes'

export interface WorkerConfig {
  /** The build this worker belongs to; names the shell cache. */
  version: string
  /** Paths fetched on install. Every one must answer, or the install fails and is retried. */
  shell: string[]
  /** The page shown for a navigation that has neither network nor cache. In `shell`. */
  offline: string
  /** Most pages, hashed files and data files kept from visits. */
  maxPages: number
  maxAssets: number
  maxData: number
  /** How long (ms) a page seen before waits for the network before its saved copy is shown. */
  pageTimeout: number
  /** How long (ms) one request may take while the worker installs. */
  installTimeout: number
}

interface CacheLike {
  match(key: string): Promise<Response | undefined>
  put(key: string, response: Response): Promise<void>
  delete(key: string): Promise<boolean>
  keys(): Promise<readonly { url: string }[]>
}

interface LifecycleEvent {
  waitUntil(work: Promise<unknown>): void
}

interface FetchLike extends LifecycleEvent {
  request: Request
  respondWith(response: Promise<Response>): void
}

interface MessageLike extends LifecycleEvent {
  data: unknown
}

/** The parts of `ServiceWorkerGlobalScope` the worker uses. */
export interface WorkerScope {
  location: { origin: string }
  caches: {
    open(name: string): Promise<CacheLike>
    keys(): Promise<string[]>
    delete(name: string): Promise<boolean>
  }
  fetch(input: string | Request, init?: RequestInit): Promise<Response>
  clients: { claim(): Promise<void> }
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', listener: (event: LifecycleEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: FetchLike) => void): void
  addEventListener(type: 'message', listener: (event: MessageLike) => void): void
}

export function serviceWorker(
  sw: WorkerScope,
  config: WorkerConfig,
  strategyFor: (request: RoutedRequest, origin: string) => Strategy,
): void {
  const origin = sw.location.origin
  const SHELL = `dt-shell-${config.version}`
  const PAGES = 'dt-pages-v1'
  const ASSETS = 'dt-assets-v1'
  const DATA = 'dt-data-v1'
  const inShell = new Set(config.shell)

  /** The cache a response belongs in, and the most it may hold (0: no limit). */
  const home = (strategy: Strategy, path: string): [name: string, max: number] => {
    if (inShell.has(path)) return [SHELL, 0]
    if (strategy === 'page') return [PAGES, config.maxPages]
    if (strategy === 'immutable') return [ASSETS, config.maxAssets]
    return [DATA, config.maxData]
  }

  /**
   * A page is kept under its path alone: the HTML is static, so `?utm=…` is the same page.
   * Data keeps its query. Both are absolute, as the Cache API requires.
   */
  const keyOf = (strategy: Strategy, url: URL) =>
    strategy === 'page' ? url.origin + url.pathname : url.origin + url.pathname + url.search

  /** Only a whole, same-origin, successful answer is kept; never one the server marks private. */
  const storable = (response: Response, strategy: Strategy) =>
    response.ok &&
    response.type === 'basic' &&
    !response.redirected &&
    !/no-store|private/i.test(response.headers.get('Cache-Control') ?? '') &&
    (strategy !== 'page' || /text\/html/i.test(response.headers.get('Content-Type') ?? ''))

  const trim = async (name: string, max: number) => {
    if (!max) return
    const cache = await sw.caches.open(name)
    const keys = await cache.keys()
    // Keys come back oldest first.
    for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key.url)
  }

  const read = async (strategy: Strategy, url: URL) => {
    const [name] = home(strategy, url.pathname)
    return (await sw.caches.open(name)).match(keyOf(strategy, url))
  }

  const write = async (strategy: Strategy, url: URL, response: Response) => {
    const [name, max] = home(strategy, url.pathname)
    await (await sw.caches.open(name)).put(keyOf(strategy, url), response)
    await trim(name, max)
  }

  /**
   * Fetch and keep, when the answer may be kept. The caller gets the response at once and whatever
   * the cache does: the write is handed to `later`, and a write that fails (storage full) only
   * means nothing was kept.
   */
  const fetchAndKeep = async (
    strategy: Strategy,
    url: URL,
    request: string | Request,
    later: (work: Promise<unknown>) => void,
    init?: RequestInit,
  ) => {
    const response = await sw.fetch(request, init)
    if (storable(response, strategy))
      later(write(strategy, url, response.clone()).catch(() => undefined))
    return response
  }

  /**
   * The hashed files a page, script or stylesheet names. Fonts are in every stylesheet for every
   * script; only the Latin WOFF2 files are taken, the ones an English page loads.
   */
  const referenced = (text: string, base: URL) => {
    const found: URL[] = []
    const relative = base.pathname.startsWith('/_astro/')
    for (const match of text.matchAll(/["'(=]((?:\/_astro\/|\.\/)[\w.@~-]+\.[a-z0-9]+)/g)) {
      const ref = match[1] ?? ''
      if (ref.startsWith('./') && !relative) continue
      const url = new URL(ref, base)
      if (!url.pathname.startsWith('/_astro/')) continue
      if (
        /\.(woff2?|ttf|otf|eot)$/.test(url.pathname) &&
        !/-latin-\d[^/]*\.woff2$/.test(url.pathname)
      )
        continue
      found.push(url)
    }
    return found
  }

  /**
   * Install: fetch the shell, then every hashed file the shell's pages need, followed through
   * the scripts' own imports. The list is read from the built pages instead of being written
   * into the worker, so it cannot disagree with them. A shell path that fails fails the install;
   * a hashed file that fails is only missed. Every
   * request has a time limit, so one that stalls cannot hold the install open.
   */
  const install = async () => {
    const shell = await sw.caches.open(SHELL)
    const queue: URL[] = []
    await Promise.all(
      config.shell.map(async (path) => {
        const url = new URL(path, origin)
        // `no-cache`: ask the server, so a new build's shell is never filled from the HTTP cache.
        const response = await sw.fetch(url.href, {
          cache: 'no-cache',
          signal: AbortSignal.timeout(config.installTimeout),
        })
        if (!response.ok || response.type !== 'basic' || response.redirected)
          throw new Error(`precache ${path}: ${response.status}`)
        if (/text\/html/i.test(response.headers.get('Content-Type') ?? ''))
          queue.push(...referenced(await response.clone().text(), url))
        await shell.put(url.href, response)
      }),
    )

    const assets = await sw.caches.open(ASSETS)
    const seen = new Set<string>()
    for (let url = queue.shift(); url; url = queue.shift()) {
      if (seen.has(url.href)) continue
      seen.add(url.href)
      try {
        // A file already held is put again, not fetched: that makes it the newest, so the
        // count limit drops files of old builds before files this build still uses.
        const response =
          (await assets.match(url.href)) ??
          (await sw.fetch(url.href, { signal: AbortSignal.timeout(config.installTimeout) }))
        if (!storable(response, 'immutable')) continue
        if (/\.(js|css)$/.test(url.pathname))
          queue.push(...referenced(await response.clone().text(), url))
        await assets.put(url.href, response)
      } catch {
        // Missed now; cached when a page asks for it.
      }
    }
    // Take over at once. Safe here because nothing the worker serves is tied to its build:
    // pages come from the network and hashed files are kept across builds, so an open tab on
    // the old build keeps working under the new worker.
    await sw.skipWaiting()
  }

  const activate = async () => {
    const keep = [SHELL, PAGES, ASSETS, DATA]
    for (const name of await sw.caches.keys())
      if (name.startsWith('dt-') && !keep.includes(name)) await sw.caches.delete(name)
    await trim(ASSETS, config.maxAssets)
    // Control the page that registered the worker, so what it opens next is kept.
    await sw.clients.claim()
  }

  /**
   * The network first. Offline: the page as last seen, then the offline page. A connection that
   * stalls counts as offline for a page seen before: after `config.pageTimeout` its saved copy is
   * shown, and the network's answer, if it comes, is kept for next time.
   */
  const page = async (event: FetchLike, url: URL) => {
    const later = (work: Promise<unknown>) => event.waitUntil(work)
    const slashed = new URL(url.href)
    if (!slashed.pathname.endsWith('/')) slashed.pathname += '/'
    const saved = async () => (await read('page', url)) ?? (await read('page', slashed))

    const network = fetchAndKeep('page', url, event.request, later)
    let timer: ReturnType<typeof setTimeout> | undefined
    const stalled = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, config.pageTimeout)
    }).then(async () => (await saved()) ?? network)
    try {
      const response = await Promise.race([network, stalled])
      // Shown from the saved copy: let the request finish, so the page is fresh next time.
      event.waitUntil(network.catch(() => undefined))
      return response
    } catch (error) {
      // An address inside an app (`/build/c/<id>/`) is that app's one page: offline, its shell.
      const app = /^\/(build|campaigns)\//.exec(url.pathname)?.[0]
      const shell = app ? await read('page', new URL(app, origin)) : undefined
      const cached =
        (await saved()) ?? shell ?? (await read('page', new URL(config.offline, origin)))
      if (cached) return cached
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  const cacheFirst = async (event: FetchLike, url: URL) =>
    (await read('immutable', url)) ??
    fetchAndKeep('immutable', url, event.request, (work) => event.waitUntil(work))

  /** The cached copy now, and a fresh one for next time, asked of the server, not the HTTP cache. */
  const refresh = async (event: FetchLike, url: URL) => {
    const cached = await read('refresh', url)
    const fresh = fetchAndKeep('refresh', url, event.request, (work) => event.waitUntil(work), {
      cache: 'no-cache',
    })
    if (!cached) return fresh
    event.waitUntil(fresh.catch(() => undefined))
    return cached
  }

  /**
   * The page that registered the worker was loaded before the worker controlled it, so nothing
   * of it was kept. It sends its own address and the files it loaded; they are fetched (from the
   * HTTP cache, mostly) and kept as if the worker had seen them.
   */
  const warm = async (pageUrl: unknown, urls: unknown[]) => {
    const writes: Promise<unknown>[] = []
    const wanted: [Strategy, URL][] = []
    const add = (raw: unknown, mode: string) => {
      if (typeof raw !== 'string') return
      const strategy = strategyFor({ url: raw, method: 'GET', mode }, origin)
      if (strategy === 'bypass' || (strategy === 'page') !== (mode === 'navigate')) return
      wanted.push([strategy, new URL(raw)])
    }
    add(pageUrl, 'navigate')
    for (const raw of urls.slice(0, 80)) add(raw, 'no-cors')
    for (const [strategy, url] of wanted) {
      try {
        url.hash = ''
        if (!(await read(strategy, url)))
          await fetchAndKeep(strategy, url, url.href, (work) => writes.push(work))
      } catch {
        // Offline already, or the file is gone: nothing to keep.
      }
    }
    await Promise.all(writes)
  }

  sw.addEventListener('install', (event) => event.waitUntil(install()))
  sw.addEventListener('activate', (event) => event.waitUntil(activate()))
  sw.addEventListener('fetch', (event) => {
    const { request } = event
    const strategy = strategyFor(
      { url: request.url, method: request.method, mode: request.mode },
      origin,
    )
    // Not answering leaves the request to the browser, untouched: sign-in, the account's API,
    // writes, other origins. A ranged request is left alone too; a cache holds whole files.
    if (strategy === 'bypass' || request.headers.has('Range')) return
    const url = new URL(request.url)
    event.respondWith(
      strategy === 'page'
        ? page(event, url)
        : strategy === 'immutable'
          ? cacheFirst(event, url)
          : refresh(event, url),
    )
  })
  sw.addEventListener('message', (event) => {
    const data = event.data as { type?: unknown; page?: unknown; urls?: unknown } | null
    if (data?.type === 'warm' && Array.isArray(data.urls))
      event.waitUntil(warm(data.page, data.urls))
  })
}
