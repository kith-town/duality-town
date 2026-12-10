import { describe, expect, it } from 'bun:test'
import { siteObservability } from '../observability'

/** The site's noise list on top of the kit's reporter (`src/lib/observability.ts`). */
describe('browser observability', () => {
  function setup() {
    const sent: Record<string, unknown>[] = []
    const target = new EventTarget()
    const o = siteObservability({ transport: (_endpoint, body) => sent.push(JSON.parse(body)) })
    const stop = o.init({ endpoint: '/__errors', release: 'abc', target })
    return { o, sent, stop, target }
  }

  it('reports a caught error to the endpoint', () => {
    const { o, sent, stop } = setup()
    o.captureException(new Error('the importer failed'))
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ message: 'the importer failed', release: 'abc' })
    stop()
  })

  it('hears uncaught errors and unhandled rejections', () => {
    const { sent, stop, target } = setup()
    const error = new Event('error') as Event & { error: unknown }
    error.error = new Error('boom')
    target.dispatchEvent(error)
    const rejection = new Event('unhandledrejection') as Event & { reason: unknown }
    rejection.reason = new Error('nope')
    target.dispatchEvent(rejection)
    expect(sent.map((r) => r.message)).toEqual(['boom', 'nope'])
    stop()
  })

  it('drops abandoned view transitions and wallet extension errors', () => {
    const { o, sent, stop } = setup()
    o.captureException(new Error('Transition was skipped'))
    o.captureException(new Error('Skipping view transition because skipTransition() was called.'))
    o.captureException(
      new TypeError("Cannot read properties of undefined (reading 'window.ethereum')"),
    )
    expect(sent).toHaveLength(0)
    stop()
  })
})
