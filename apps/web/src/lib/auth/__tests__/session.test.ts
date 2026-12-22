import { afterEach, describe, expect, test } from 'bun:test'
import { AUTH_PATHS } from '../paths'
import { refreshSession, sessionState } from '../session'

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})

const answer = (ok: boolean, after: number) =>
  new Promise<Response>(resolve =>
    setTimeout(
      () =>
        resolve(
          ok
            ? Response.json({ account: 'acct-1', name: 'Sam', avatarUrl: null })
            : new Response('', { status: 401 })
        ),
      after
    )
  )

describe('asking who is signed in again', () => {
  test('a dropped network is tried again', async () => {
    // Signed out first: the module's state is shared with the other test files.
    globalThis.fetch = (() => answer(false, 0)) as unknown as typeof fetch
    await refreshSession()
    expect(sessionState().status).toBe('signedOut')
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError('offline')),
      () => answer(true, 0)
    ]
    // Only the session asks count: a list synced by another test file may ask for its own.
    globalThis.fetch = ((url: string) =>
      url === AUTH_PATHS.session
        ? (answers.shift() as () => Promise<Response>)()
        : answer(false, 0)) as unknown as typeof fetch
    await refreshSession()
    expect(sessionState().status).toBe('signedIn')
  })

  test("an older ask's late answer never undoes a newer one", async () => {
    // Both settle: signed in by the newer ask, which answered first.
    const answers = [answer(false, 40), answer(true, 5)]
    globalThis.fetch = ((url: string) =>
      url === AUTH_PATHS.session ? answers.shift() : answer(false, 0)) as unknown as typeof fetch
    await Promise.all([refreshSession(), refreshSession()])
    expect(sessionState().status).toBe('signedIn')
  })

  test('a Worker in trouble says nothing about who is signed in', async () => {
    globalThis.fetch = (() => answer(true, 0)) as unknown as typeof fetch
    await refreshSession()
    const answers = [
      new Response('oops', { status: 503 }),
      new Response('', { status: 429 }),
      new Response('oops', { status: 500 })
    ]
    // Only the session asks count, as above.
    globalThis.fetch = (async (url: string) =>
      url === AUTH_PATHS.session ? answers.shift() : answer(false, 0)) as unknown as typeof fetch
    expect(await refreshSession()).toBe(false)
    expect(sessionState().status).toBe('signedIn')
  })
})
