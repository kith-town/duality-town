import { describe, expect, it } from 'bun:test'
import { createBrowserObservability, MAX_REPORTS_PER_PAGE } from '../observability'

/** The browser's error reporter (`src/lib/observability.ts`). */

function setup() {
  const sent: Record<string, unknown>[] = []
  const target = new EventTarget()
  const o = createBrowserObservability()
  const stop = o.init({
    endpoint: '/__errors',
    release: 'abc',
    target,
    transport: (_endpoint, body) => sent.push(JSON.parse(body)),
  })
  return { o, sent, target, stop }
}

function errorEvent(error: unknown): Event {
  const event = new Event('error') as Event & { error: unknown; message: string }
  event.error = error
  event.message = String(error)
  return event
}

describe('browser observability', () => {
  it('sends nothing before init', () => {
    const sent: string[] = []
    const o = createBrowserObservability()
    o.captureException(new Error('early'))
    expect(sent).toHaveLength(0)
  })

  it('reports uncaught errors and unhandled rejections, once per error', () => {
    const { sent, target } = setup()
    const boom = new Error('boom')
    target.dispatchEvent(errorEvent(boom))
    target.dispatchEvent(errorEvent(boom))
    const rejection = new Event('unhandledrejection') as Event & { reason: unknown }
    rejection.reason = 'nope'
    target.dispatchEvent(rejection)
    expect(sent.map((r) => r.message)).toEqual(['boom', 'nope'])
    expect(sent[0]).toMatchObject({ name: 'Error', release: 'abc', tags: { handler: 'error' } })
    expect(sent[1]).toMatchObject({ name: 'NonError', tags: { handler: 'unhandledrejection' } })
  })

  it('drops browser noise and extension errors', () => {
    const { o, sent } = setup()
    o.captureException(new Error('ResizeObserver loop completed with undelivered notifications.'))
    const ext = new Error('Failed to connect to MetaMask')
    ext.stack = 'Error: Failed\n  at chrome-extension://abc/inpage.js:1:1'
    o.captureException(ext)
    expect(sent).toHaveLength(0)
  })

  it('sends at most a page’s worth', () => {
    const { o, sent } = setup()
    for (let i = 0; i < MAX_REPORTS_PER_PAGE + 5; i++) o.captureException(new Error(`e${i}`))
    expect(sent).toHaveLength(MAX_REPORTS_PER_PAGE)
  })

  it('reloads once for a missing chunk, reporting it under one fingerprint', () => {
    const { o, sent } = setup()
    const target = new EventTarget()
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage
    let reloads = 0
    o.installChunkRecovery({ target, storage, reload: () => reloads++, now: () => 100_000 })
    const event = new Event('vite:preloadError', { cancelable: true }) as Event & { payload: Error }
    event.payload = new Error('Failed to fetch dynamically imported module /_astro/x.js')
    target.dispatchEvent(event)
    expect(reloads).toBe(1)
    expect(event.defaultPrevented).toBe(true)
    expect(sent[0]).toMatchObject({
      fingerprint: ['chunk-preload-error'],
      tags: { recovered: 'true' },
    })
  })
})
