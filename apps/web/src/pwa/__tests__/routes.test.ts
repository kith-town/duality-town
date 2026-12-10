import { describe, expect, test } from 'bun:test'
import { strategyFor } from '../routes'

const ORIGIN = 'https://duality.town'
const get = (path: string, mode = 'no-cors') =>
  strategyFor({ url: new URL(path, ORIGIN).href, method: 'GET', mode }, ORIGIN)
const open = (path: string) => get(path, 'navigate')

describe('strategyFor', () => {
  test('pages are network-first, with or without a query', () => {
    for (const path of ['/', '/classes/bard/', '/2.0/rules/', '/build/', '/campaigns/', '/api/'])
      expect(open(path)).toBe('page')
    expect(open('/classes/bard/?utm_source=x')).toBe('page')
  })

  test('hashed files are cache-first', () => {
    expect(get('/_astro/client.B5lD3rTT.js')).toBe('immutable')
    expect(get('/_astro/montserrat-latin-400-normal.BLhwKU8k.woff2', 'cors')).toBe('immutable')
  })

  test('icons, the search index and the public dataset are served stale and refreshed', () => {
    for (const path of [
      '/search.json',
      '/favicon.svg',
      '/manifest.webmanifest',
      '/apple-touch-icon.png',
      '/icons/icon-192.png',
      '/domains/arcana.png',
      '/api/classes.json',
      '/api/v1/index.json',
      '/api/v1/2.0/classes.json',
      '/api/v1/latest/classes/bard.json',
    ])
      expect(get(path, 'cors')).toBe('refresh')
  })

  test('sign-in and the account are never touched, however they are asked for', () => {
    for (const path of [
      '/auth/session/',
      '/auth/sign-in/',
      '/auth/callback/?code=1&state=2',
      '/auth',
      '/AUTH/session/',
      '/%61uth/session/',
      '/api/characters/',
      '/api/characters/abc/',
      '/api/characters.json',
      '/api/campaigns/abc/',
      '/api/portraits/abc.png',
      '/api/portraits/abc.json',
      '/api/anything-new/',
      '/api/tables/abc/',
      '/join/AbCdEfGhIjKlMnOpQr/',
      '/c/AbCdEfGhIjKlMnOpQrStUv/',
      '/t/0123456789abcdef0123456789abcdef/',
    ]) {
      expect(get(path, 'cors')).toBe('bypass')
      expect(open(path)).toBe('bypass')
    }
  })

  test('only GET is answered', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])
      for (const path of ['/', '/_astro/a.js', '/api/classes.json', '/api/characters/'])
        expect(strategyFor({ url: ORIGIN + path, method, mode: 'navigate' }, ORIGIN)).toBe('bypass')
  })

  test('other origins are left alone', () => {
    for (const url of [
      'https://www.daggerheart.com/',
      'https://cdn.discordapp.com/avatars/1/a.png',
      'http://duality.town/_astro/a.js',
      'https://duality.town.example/_astro/a.js',
      'not a url',
    ])
      expect(strategyFor({ url, method: 'GET', mode: 'navigate' }, ORIGIN)).toBe('bypass')
  })

  test('anything unnamed that is not a page load goes to the network', () => {
    for (const path of ['/sitemap-index.xml', '/classes/bard/', '/unknown.png', '/domains/'])
      expect(get(path)).toBe('bypass')
    expect(get('/sw.js')).toBe('bypass')
    expect(open('/sw.js')).toBe('bypass')
  })

  test('a malformed path is bypassed, not thrown on', () => {
    expect(
      strategyFor({ url: `${ORIGIN}/%E0%A4%A`, method: 'GET', mode: 'navigate' }, ORIGIN),
    ).toBe('bypass')
  })
})
