import { afterEach, describe, expect, test } from 'bun:test'
import { refreshSession, sessionState } from '../session'

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})

const answer = (ok: boolean, after: number) =>
  new Promise<Response>((resolve) =>
    setTimeout(
      () =>
        resolve(
          ok
            ? Response.json({ account: 'acct-1', name: 'Sam', avatarUrl: null })
            : new Response('', { status: 401 }),
        ),
      after,
    ),
  )

describe('asking who is signed in again', () => {
  test('a dropped network is tried again', async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError('offline')),
      () => answer(true, 0),
    ]
    globalThis.fetch = (() =>
      (answers.shift() as () => Promise<Response>)()) as unknown as typeof fetch
    expect(sessionState().status).toBe('loading')
    await refreshSession()
    expect(sessionState().status).toBe('signedIn')
  })

  test("an older ask's late answer never undoes a newer one", async () => {
    // Both settle: signed in by the newer ask, which answered first.
    const answers = [answer(false, 40), answer(true, 5)]
    globalThis.fetch = (() => answers.shift() as Promise<Response>) as unknown as typeof fetch
    await Promise.all([refreshSession(), refreshSession()])
    expect(sessionState().status).toBe('signedIn')
  })
})
