import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { ERROR_REPORT_PATH, handleErrorReport, type RateLimiter, reportError } from '../errors'

/** The browser's error reports and the Worker's own (`src/server/errors.ts`). */

const URL_ = `https://duality.town${ERROR_REPORT_PATH}`
let logged: unknown[][]
let spy: ReturnType<typeof spyOn>

beforeEach(() => {
  logged = []
  spy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args)
  })
})
afterEach(() => spy.mockRestore())

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...headers },
  })

describe('handleErrorReport', () => {
  it('logs a report as an Error, without the page’s query or hash, and answers 204', async () => {
    const res = await handleErrorReport(
      post({
        name: 'TypeError',
        message: 'x is undefined',
        stack: 'TypeError: x is undefined\n  at a.js:1:2',
        url: 'https://duality.town/build/?q=1#/c/abc123',
        release: 'abc',
        tags: { step: 'demiplane-import', bad: 3 },
      }),
      { app: 'web' },
    )
    expect(res.status).toBe(204)
    const [error, context] = logged[0] as [Error, Record<string, unknown>]
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('TypeError')
    expect(error.message).toBe('x is undefined')
    expect(context.url).toBe('https://duality.town/build/')
    expect(context.tags).toEqual({ step: 'demiplane-import' })
    expect(context.source).toBe('browser')
  })

  it('groups a fingerprinted report by its fingerprint', async () => {
    await handleErrorReport(
      post({ message: 'Failed to fetch /_astro/a1b2.js', fingerprint: ['chunk-preload-error'] }),
      { app: 'web' },
    )
    const [error, context] = logged[0] as [Error, Record<string, unknown>]
    expect(error.message).toBe('chunk-preload-error')
    expect(context.message).toBe('Failed to fetch /_astro/a1b2.js')
  })

  it('refuses what is not a report, never with a 5xx', async () => {
    expect((await handleErrorReport(post('not json'), { app: 'web' })).status).toBe(400)
    expect((await handleErrorReport(post({ nope: 1 }), { app: 'web' })).status).toBe(400)
    expect((await handleErrorReport(new Request(URL_), { app: 'web' })).status).toBe(405)
    const big = post({ message: 'x'.repeat(20_000) })
    expect((await handleErrorReport(big, { app: 'web' })).status).toBe(413)
    expect(logged).toHaveLength(0)
  })

  it('answers 429 past the rate limit, logging nothing', async () => {
    const limiter: RateLimiter = { limit: async () => ({ success: false }) }
    const res = await handleErrorReport(post({ message: 'x' }), { app: 'web', limiter })
    expect(res.status).toBe(429)
    expect(logged).toHaveLength(0)
  })
})

describe('reportError', () => {
  it('logs at error level with the first line as the message', () => {
    reportError(new Error('Invalid Form Body\nfield: bad'), { step: 'x' })
    const [, context] = logged[0] as [Error, Record<string, unknown>]
    expect(context).toEqual({ message: 'Error: Invalid Form Body field: bad', step: 'x' })
  })
})
