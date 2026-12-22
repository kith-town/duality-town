import { afterEach, describe, expect, test } from 'bun:test'
import { AUTH_PATHS } from '../paths'
import { endSession, leavingKith, refreshSession, sessionState, signUpHref } from '../session'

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
    // Answered, so the page stops asking behind the next test's back.
    globalThis.fetch = (() => answer(true, 0)) as unknown as typeof fetch
    expect(await refreshSession()).toBe(true)
  })

  test('an answer to an ask from before the change, or before signing out, does not count', async () => {
    const late = Promise.withResolvers<Response>()
    let asks = 0
    // The first ask is slow, and everything after it is refused.
    globalThis.fetch = (async (url: string) => {
      if (url !== AUTH_PATHS.session) return answer(false, 0)
      return asks++ === 0 ? late.promise : new Response('oops', { status: 500 })
    }) as unknown as typeof fetch
    const first = refreshSession()
    expect(await refreshSession()).toBe(false)
    late.resolve(new Response('', { status: 401 }))
    expect(await first).toBe(false)
    expect(sessionState().status).toBe('signedIn')

    const slow = Promise.withResolvers<Response>()
    globalThis.fetch = (async (url: string) =>
      url === AUTH_PATHS.session
        ? slow.promise
        : new Response(null, { status: 204 })) as unknown as typeof fetch
    const asking = refreshSession()
    await endSession(AbortSignal.timeout(1000))
    slow.resolve(await answer(true, 0))
    await asking
    expect(sessionState().status).toBe('signedOut')
  }, 10_000)
})

describe('leaving this page for an account', () => {
  const realWindow = globalThis.window
  const realDocument = globalThis.document
  afterEach(() => {
    globalThis.window = realWindow
    globalThis.document = realDocument
  })
  /** The browser at `href`, and where the page sends it. */
  const at = (href: string) => {
    const { hostname, pathname, search, hash } = new URL(href)
    const went: string[] = []
    globalThis.window = {
      location: { hostname, pathname, search, hash, assign: (to: string) => went.push(to) },
      // Gone as soon as it is sent.
      addEventListener: (_: string, gone: () => void) => gone()
    } as unknown as typeof window
    globalThis.document = { body: { children: [] } } as unknown as typeof document
    return went
  }

  test('Create account comes back to the page it was pressed on', () => {
    at('https://duality.town/build/c/ch1/?tab=notes#gear')
    expect(signUpHref()).toBe(`/sign-up/?to=${encodeURIComponent('/build/c/ch1/?tab=notes#gear')}`)
    // On a sign-in page, on to wherever that page was going, or nowhere in particular.
    at('https://duality.town/sign-in/?to=%2Fcampaigns%2F')
    expect(signUpHref()).toBe(`/sign-up/?to=${encodeURIComponent('/campaigns/')}`)
    at('https://duality.town/sign-in/')
    expect(signUpHref()).toBe('/sign-up/')
  })

  test('signing out goes on to Kith.town, which sends the browser back here', async () => {
    const went = at('https://duality.town/campaigns/')
    globalThis.fetch = (async () => new Response()) as unknown as typeof fetch
    expect(await leavingKith()()).toBe('done')
    expect(went).toHaveLength(1)
    const to = new URL(went[0] as string)
    expect(to.origin).toBe('https://kith.town')
    expect(to.searchParams.get('to')).toBe('/campaigns/')
    expect([...to.searchParams.values()]).toContain('duality-town')
  })

  test('stays on the page, and says so, when Kith.town does not answer', async () => {
    const went = at('https://duality.town/campaigns/')
    globalThis.fetch = (() =>
      Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch
    expect(await leavingKith()()).toBe('away')
    expect(went).toEqual([])
  })

  test('nothing to end on Kith.town from a local build', async () => {
    const went = at('http://localhost:4321/campaigns/')
    expect(await leavingKith()()).toBe('done')
    expect(went).toEqual([])
  })
})
