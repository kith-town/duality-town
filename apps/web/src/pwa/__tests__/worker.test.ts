/**
 * The worker as it ships: the text of `/sw.js` is evaluated against a fake scope, so the
 * stringified functions are what is tested, not only their TypeScript.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { SHELL, workerSource } from '../source'

const ORIGIN = 'https://duality.town'

type Listener = (event: never) => void

/**
 * A site: path to [content type, body]. `online` false makes every fetch fail, `stalled` makes it
 * never answer, and `full` makes every cache write fail.
 */
function fakeScope(site: Record<string, [type: string, body: string]>) {
  const stores = new Map<string, Map<string, Response>>()
  const listeners = new Map<string, Listener>()
  const fetched: string[] = []
  const state = { online: true, full: false, stalled: false, skipped: false, claimed: false }
  const scope = {
    location: { origin: ORIGIN },
    caches: {
      async open(name: string) {
        let store = stores.get(name)
        if (!store) {
          store = new Map()
          stores.set(name, store)
        }
        const entries = store
        return {
          match: async (key: string) => entries.get(key)?.clone(),
          put: async (key: string, response: Response) => {
            if (state.full) throw new DOMException('Quota exceeded', 'QuotaExceededError')
            entries.delete(key)
            entries.set(key, response)
          },
          delete: async (key: string) => entries.delete(key),
          keys: async () => [...entries.keys()].map((url) => ({ url })),
        }
      },
      /** Any cache's copy, as `caches.match` looks in every cache on the origin. */
      async match(key: string) {
        for (const store of stores.values()) {
          const hit = store.get(key)
          if (hit) return hit.clone()
        }
        return undefined
      },
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
    async fetch(input: string | Request) {
      const url = new URL(typeof input === 'string' ? input : input.url)
      fetched.push(url.pathname)
      if (!state.online) throw new TypeError('Failed to fetch')
      // A connection that never answers.
      if (state.stalled) await new Promise(() => undefined)
      const hit = site[url.pathname]
      const response = hit
        ? new Response(hit[1], { headers: { 'Content-Type': hit[0] } })
        : new Response('not found', { status: 404 })
      // A Response made by hand has type "default"; one from the network, same origin, "basic".
      Object.defineProperty(response, 'type', { value: 'basic' })
      const clone = response.clone.bind(response)
      response.clone = () => Object.defineProperty(clone(), 'type', { value: 'basic' })
      return response
    },
    clients: {
      claim: async () => {
        state.claimed = true
      },
      /** No window is open. */
      matchAll: async () => [],
    },
    skipWaiting: async () => {
      state.skipped = true
    },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  }

  /** Dispatch a lifecycle event and wait for what it asked to wait for. */
  const lifecycle = async (type: 'install' | 'activate' | 'message', data?: unknown) => {
    const work: Promise<unknown>[] = []
    listeners.get(type)?.({ data, waitUntil: (p: Promise<unknown>) => work.push(p) } as never)
    await Promise.all(work)
  }

  /** Dispatch a fetch. `undefined`: the worker did not answer (the browser would). */
  const request = async (path: string, init: { method?: string; mode?: string } = {}) => {
    const work: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    const url = new URL(path, ORIGIN).href
    listeners.get('fetch')?.({
      request: {
        url,
        method: init.method ?? 'GET',
        mode: init.mode ?? 'no-cors',
        headers: new Headers(),
      },
      respondWith: (response: Promise<Response>) => {
        answer = response
      },
      waitUntil: (p: Promise<unknown>) => work.push(p),
    } as never)
    const response = answer ? await answer.catch((error: unknown) => error as Error) : undefined
    // A request that never answers is never done; everything else the worker asked to wait for is.
    if (!state.stalled) await Promise.all(work)
    return response
  }

  const cached = (name: string) =>
    [...(stores.get(name)?.keys() ?? [])].map((k) => new URL(k).pathname)
  /** The worker as built, with the page's wait for a stalled network cut to `pageTimeout` ms. */
  const run = (version: string, pageTimeout = 20) =>
    new Function(
      'self',
      workerSource(version).replace(/"pageTimeout":\d+/, `"pageTimeout":${pageTimeout}`),
    )(scope)

  return { run, lifecycle, request, cached, fetched, state, stores }
}

const html = (...assets: string[]): [string, string] => [
  'text/html; charset=utf-8',
  `<!doctype html><link rel="stylesheet" href="/_astro/Base.aaa.css">${assets
    .map((a) => `<script type="module" src="/_astro/${a}"></script>`)
    .join('')}<astro-island component-url="/_astro/App.bbb.js"></astro-island>`,
]
const SITE: Record<string, [string, string]> = {
  '/': html(),
  '/offline/': html(),
  '/build/': html('client.ccc.js'),
  '/campaigns/': html(),
  '/rules/': html(),
  '/classes/bard/': html(),
  ...Object.fromEntries(
    SHELL.filter((path) => path.startsWith('/domains/')).map((path) => [
      path,
      ['image/png', 'png'],
    ]),
  ),
  '/manifest.webmanifest': ['application/manifest+json', '{}'],
  '/favicon.svg': ['image/svg+xml', '<svg/>'],
  '/logo.svg': ['image/svg+xml', '<svg/>'],
  '/apple-touch-icon.png': ['image/png', 'png'],
  '/icons/icon-192.png': ['image/png', 'png'],
  '/icons/icon-512.png': ['image/png', 'png'],
  '/icons/icon-maskable-512.png': ['image/png', 'png'],
  '/search.json': ['application/json', '[]'],
  '/auth/session/': ['application/json', '{"user":null}'],
  '/_astro/Base.aaa.css': [
    'text/css',
    '@font-face{src:url(/_astro/montserrat-latin-400-normal.x1.woff2) format("woff2"),url(/_astro/montserrat-latin-400-normal.x2.woff)}@font-face{src:url(/_astro/montserrat-cyrillic-400-normal.x3.woff2)}',
  ],
  '/_astro/App.bbb.js': [
    'text/javascript',
    'import{a}from"./react.ddd.js";import("./lazy.eee.js")',
  ],
  '/_astro/client.ccc.js': ['text/javascript', 'import"./react.ddd.js"'],
  '/_astro/react.ddd.js': ['text/javascript', 'export const a=1'],
  '/_astro/lazy.eee.js': ['text/javascript', 'export{}'],
  '/_astro/montserrat-latin-400-normal.x1.woff2': ['font/woff2', 'f'],
  '/_astro/montserrat-latin-400-normal.x2.woff': ['font/woff', 'f'],
  '/_astro/montserrat-cyrillic-400-normal.x3.woff2': ['font/woff2', 'f'],
  '/_astro/late.fff.js': ['text/javascript', 'export{}'],
}

describe('the service worker', () => {
  let site: typeof SITE
  let sw: ReturnType<typeof fakeScope>
  beforeEach(async () => {
    site = { ...SITE }
    sw = fakeScope(site)
    sw.run('1')
    await sw.lifecycle('install')
    await sw.lifecycle('activate')
  })

  test('install keeps the shell and the hashed files its pages need, and takes over', () => {
    expect(sw.cached('dt-shell-1').sort()).toEqual([...SHELL].sort())
    expect(sw.cached('dt-assets-v1').sort()).toEqual([
      '/_astro/App.bbb.js',
      '/_astro/Base.aaa.css',
      '/_astro/client.ccc.js',
      '/_astro/lazy.eee.js',
      '/_astro/montserrat-latin-400-normal.x1.woff2',
      '/_astro/react.ddd.js',
    ])
    expect(sw.state).toMatchObject({ skipped: true, claimed: true })
  })

  test('install fails when a shell page is missing', async () => {
    const { '/build/': _, ...rest } = site
    const broken = fakeScope(rest)
    broken.run('1')
    expect(broken.lifecycle('install')).rejects.toThrow('precache /build/: 404')
  })

  test('a page comes from the network when there is one, even when cached', async () => {
    site['/classes/bard/'] = ['text/html', 'first']
    expect(
      await ((await sw.request('/classes/bard/', { mode: 'navigate' })) as Response).text(),
    ).toBe('first')
    site['/classes/bard/'] = ['text/html', 'second']
    expect(
      await ((await sw.request('/classes/bard/', { mode: 'navigate' })) as Response).text(),
    ).toBe('second')
    expect(await ((await sw.request('/', { mode: 'navigate' })) as Response).text()).toBe(
      site['/']?.[1] ?? '',
    )
  })

  test('offline, a page seen before is shown, and an unseen one gets the offline page', async () => {
    site['/classes/bard/'] = ['text/html', 'bard']
    site['/offline/'] = ['text/html', 'offline page']
    sw = fakeScope(site)
    sw.run('1')
    await sw.lifecycle('install')
    await sw.request('/classes/bard/?from=search', { mode: 'navigate' })
    sw.state.online = false
    const text = async (path: string) =>
      ((await sw.request(path, { mode: 'navigate' })) as Response).text()
    expect(await text('/classes/bard/')).toBe('bard')
    expect(await text('/classes/bard')).toBe('bard')
    expect(await text('/build/')).toBe(site['/build/']?.[1] ?? '')
    expect(await text('/classes/wizard/')).toBe('offline page')
    // An address inside an app, never opened before: the app's page, which reads its own address.
    expect(await text('/build/c/abcd/level/')).toBe(site['/build/']?.[1] ?? '')
    expect(await text('/campaigns/g/abcd/')).toBe(site['/campaigns/']?.[1] ?? '')
  })

  test('a failed or missing page is passed through and not kept', async () => {
    const response = (await sw.request('/nope/', { mode: 'navigate' })) as Response
    expect(response.status).toBe(404)
    expect(sw.cached('dt-pages-v1')).toEqual([])
  })

  test('hashed files are fetched once', async () => {
    await sw.request('/_astro/late.fff.js')
    sw.fetched.length = 0
    expect(((await sw.request('/_astro/late.fff.js')) as Response).status).toBe(200)
    expect(sw.fetched).toEqual([])
  })

  test('data is served from the cache and refreshed behind it', async () => {
    site['/api/classes.json'] = ['application/json', '[1]']
    expect(
      await ((await sw.request('/api/classes.json', { mode: 'cors' })) as Response).text(),
    ).toBe('[1]')
    site['/api/classes.json'] = ['application/json', '[2]']
    expect(
      await ((await sw.request('/api/classes.json', { mode: 'cors' })) as Response).text(),
    ).toBe('[1]')
    expect(
      await ((await sw.request('/api/classes.json', { mode: 'cors' })) as Response).text(),
    ).toBe('[2]')
  })

  test('a full cache never fails a request the network answered', async () => {
    sw.state.full = true
    expect(((await sw.request('/_astro/late.fff.js')) as Response).status).toBe(200)
    expect(((await sw.request('/api/classes.json', { mode: 'cors' })) as Response).status).toBe(404)
    expect(((await sw.request('/classes/bard/', { mode: 'navigate' })) as Response).status).toBe(
      200,
    )
    expect(sw.cached('dt-assets-v1')).not.toContain('/_astro/late.fff.js')
  })

  test('on a stalled connection a page seen before is shown from its saved copy', async () => {
    site['/classes/bard/'] = ['text/html', 'bard']
    await sw.request('/classes/bard/', { mode: 'navigate' })
    sw.state.stalled = true
    expect(
      await ((await sw.request('/classes/bard/', { mode: 'navigate' })) as Response).text(),
    ).toBe('bard')
  })

  test('on a stalled connection an address inside an app gets the app’s page', async () => {
    sw.state.stalled = true
    expect(
      await ((await sw.request('/campaigns/g/abcd/', { mode: 'navigate' })) as Response).text(),
    ).toBe(site['/campaigns/']?.[1] ?? '')
  })

  test('an address with a query is not kept as a second copy of a file', async () => {
    expect(await sw.request('/search.json?i=1', { mode: 'cors' })).toBeUndefined()
    expect(await sw.request('/api/v1/..%2fcharacters/x.json', { mode: 'cors' })).toBeUndefined()
  })

  test('sign-in, the account and writes are not answered and never cached', async () => {
    expect(await sw.request('/auth/session/', { mode: 'cors' })).toBeUndefined()
    expect(await sw.request('/auth/session/', { mode: 'navigate' })).toBeUndefined()
    expect(await sw.request('/api/characters/', { mode: 'cors' })).toBeUndefined()
    expect(await sw.request('/build/', { method: 'POST', mode: 'navigate' })).toBeUndefined()
    sw.state.online = false
    expect(await sw.request('/auth/session/', { mode: 'cors' })).toBeUndefined()
    for (const store of sw.stores.values())
      for (const key of store.keys()) expect(key).not.toMatch(/\/auth\/|\/api\/characters/)
  })

  test('the next build replaces the shell and keeps what was opened', async () => {
    await sw.request('/classes/bard/', { mode: 'navigate' })
    site['/'] = ['text/html', 'new home']
    sw.fetched.length = 0
    sw.run('2')
    await sw.lifecycle('install')
    await sw.lifecycle('activate')
    // `dt-builds` is the kit's own note of which build installed when, not a cache of the site.
    expect([...sw.stores.keys()].filter((name) => name !== 'dt-builds').sort()).toEqual([
      'dt-assets-v1',
      'dt-pages-v1',
      'dt-shell-2',
    ])
    expect(sw.cached('dt-pages-v1')).toEqual(['/classes/bard/'])
    // Hashed files already held are not downloaded again.
    expect(sw.fetched.filter((path) => path.startsWith('/_astro/'))).toEqual([])
    sw.state.online = false
    expect(await ((await sw.request('/', { mode: 'navigate' })) as Response).text()).toBe(
      'new home',
    )
  })

  test('the first page tells the worker what it loaded before the worker was there', async () => {
    await sw.lifecycle('message', {
      type: 'warm',
      page: `${ORIGIN}/classes/bard/#features`,
      urls: [
        `${ORIGIN}/_astro/late.fff.js`,
        `${ORIGIN}/auth/session/`,
        `${ORIGIN}/domains/missing.png`,
        'https://cdn.discordapp.com/avatars/1/a.png',
        42,
      ],
    })
    expect(sw.cached('dt-pages-v1')).toEqual(['/classes/bard/'])
    expect(sw.cached('dt-assets-v1')).toContain('/_astro/late.fff.js')
    expect(sw.fetched).not.toContain('/auth/session/')
    expect(sw.cached('dt-data-v1')).toEqual([])
  })
})
