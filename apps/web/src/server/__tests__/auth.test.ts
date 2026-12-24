import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import type { SessionAnswer } from '../../lib/auth/paths'
import {
  AUTH_PATHS,
  KITH,
  SIGN_IN_AWAY,
  SIGN_IN_FAILED,
  SITE_HOST,
  signInFor
} from '../../lib/auth/paths'
import type { AuthDeps } from '../auth/index'
import { discordAvatar, handleAuth, identityOf, KITH_AWAY } from '../auth/index'
import { SESSION_MS, waitingFor } from '../auth/store'
import { handleCharacters } from '../characters'
import { memoryStore } from './bucket'
import { testSql } from './db'

/** Sign-in on the Worker (`src/server/auth/`): Discord's round trip, the cookie, who it signs in. */

const ORIGIN = 'https://duality.town'
type Call = { url: string; authorization: string | null }
let calls: Call[]
let discordUser: Record<string, unknown>
const kithHealth = new URL(KITH.health, KITH.handOff).href
let kithWell = true

beforeEach(() => {
  calls = []
  kithWell = true
  discordUser = { id: '80351110224678912', username: 'rae', global_name: 'Rae Voss', avatar: null }
  spyOn(globalThis, 'fetch').mockImplementation((async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const request = new Request(input, init)
    calls.push({ url: request.url, authorization: request.headers.get('authorization') })
    if (request.url === 'https://discord.com/api/oauth2/token')
      return Response.json({ access_token: 'discord-token', token_type: 'Bearer' })
    // The kit asks Discord's versioned API.
    if (request.url === 'https://discord.com/api/v10/users/@me') return Response.json(discordUser)
    if (request.url === kithHealth) return new Response(null, { status: kithWell ? 200 : 503 })
    return new Response('unexpected', { status: 500 })
  }) as unknown as typeof fetch)
})
afterEach(() => {
  ;(globalThis.fetch as unknown as { mockRestore: () => void }).mockRestore()
})

function deps(overrides: Partial<AuthDeps> = {}): AuthDeps {
  return { sql: testSql(), discord: { clientId: 'client', clientSecret: 'secret' }, ...overrides }
}

const get = (path: string, cookie = '') => new Request(`${ORIGIN}${path}`, { headers: { cookie } })
const post = (path: string, cookie = '', origin = ORIGIN) =>
  new Request(`${ORIGIN}${path}`, { method: 'POST', headers: { cookie, origin } })

async function answer(request: Request, d: AuthDeps): Promise<Response> {
  const res = await handleAuth(request, d)
  if (res === null) throw new Error(`no answer for ${request.url}`)
  return res
}

const cookies = (res: Response) => res.headers.getSetCookie().map(c => c.split(';')[0] ?? '')

/** The whole round trip: the session cookie it ends with. */
async function signedIn(d: AuthDeps, to = '/build/#/c/abc12345'): Promise<string> {
  const start = await answer(get(`${AUTH_PATHS.signIn}?to=${encodeURIComponent(to)}`), d)
  const oauth = cookies(start).find(c => c.startsWith('dt_oauth=')) ?? ''
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
  const back = await answer(get(`${AUTH_PATHS.callback}?code=abc&state=${state}`, oauth), d)
  expect(back.headers.get('location')).toBe(to)
  return cookies(back).find(c => c.startsWith('dt_session=')) ?? ''
}

describe('signing in with Discord', () => {
  it('answers 503 where the Discord application is not configured', async () => {
    const res = await answer(get(AUTH_PATHS.signIn), deps({ discord: undefined }))
    expect(res.status).toBe(503)
  })

  it('sends the player to Discord with PKCE and this origin’s callback', async () => {
    const res = await answer(get(AUTH_PATHS.signIn), deps())
    const to = new URL(res.headers.get('location') ?? '')
    expect(to.origin + to.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/callback/`)
    expect(to.searchParams.get('code_challenge_method')).toBe('S256')
    expect(to.searchParams.get('scope')).toBe('identify email')
    expect(res.headers.get('set-cookie')).toContain('HttpOnly; SameSite=Lax; Secure')
  })

  it('opens a session and comes back to the page the player left', async () => {
    const d = deps()
    const session = await signedIn(d)
    expect(session).toMatch(/^dt_session=[0-9a-f]{64}$/)
    expect(calls.map(c => c.url)).toEqual([
      'https://discord.com/api/oauth2/token',
      'https://discord.com/api/v10/users/@me'
    ])
    const res = await answer(get(AUTH_PATHS.session, session), d)
    const who = (await res.json()) as SessionAnswer
    expect(who.name).toBe('Rae Voss')
    expect(who.avatarUrl).toStartWith('https://cdn.discordapp.com/embed/avatars/')
  })

  it('answers with or without the closing slash', async () => {
    const d = deps()
    const session = await signedIn(d)
    expect((await answer(get('/auth/session', session), d)).status).toBe(200)
  })

  it('signs the same Discord account in to the same account', async () => {
    const d = deps()
    const a = await identityOf(get('/', await signedIn(d)), d.sql)
    const b = await identityOf(get('/', await signedIn(d)), d.sql)
    expect(a?.accountId).toBeDefined()
    expect(b?.accountId).toBe(a?.accountId)
    expect(a?.discordId).toBe('80351110224678912')
  })

  it('never returns to another site', async () => {
    const d = deps()
    for (const to of ['https://evil.example/', '//evil.example/', '/\\evil.example']) {
      const start = await answer(get(`${AUTH_PATHS.signIn}?to=${encodeURIComponent(to)}`), d)
      const oauth = cookies(start).find(c => c.startsWith('dt_oauth=')) ?? ''
      const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
      const back = await answer(get(`${AUTH_PATHS.callback}?code=abc&state=${state}`, oauth), d)
      expect(back.headers.get('location')).toBe('/build/')
    }
  })

  it('opens nothing for a forged or cancelled round trip', async () => {
    const d = deps()
    const start = await answer(get(AUTH_PATHS.signIn), d)
    const oauth = cookies(start).find(c => c.startsWith('dt_oauth=')) ?? ''
    const forged = await answer(get(`${AUTH_PATHS.callback}?code=abc&state=nope`, oauth), d)
    expect(cookies(forged).some(c => c.startsWith('dt_session='))).toBe(false)
    const cancelled = await answer(get(`${AUTH_PATHS.callback}?error=access_denied`, oauth), d)
    expect(cookies(cancelled).some(c => c.startsWith('dt_session='))).toBe(false)
    expect(calls).toEqual([])
  })

  it('keeps only a hash of the session token', async () => {
    const d = deps()
    const token = (await signedIn(d)).split('=')[1] ?? ''
    const rows = await d.sql.all<{ id: string }>('select id from sessions')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).not.toBe(token)
  })
})

describe('a session', () => {
  it('is nobody without a cookie, or with one that names no session', async () => {
    const d = deps()
    expect((await answer(get(AUTH_PATHS.session), d)).status).toBe(401)
    expect((await answer(get(AUTH_PATHS.session, 'dt_session=nope'), d)).status).toBe(401)
    expect(await identityOf(get('/', 'dt_session=nope'), d.sql)).toBeNull()
  })

  it('ends after thirty days unused, and is renewed when used in its second half', async () => {
    let now = 1_000_000
    const d = deps({ now: () => now })
    const session = await signedIn(d)
    now += SESSION_MS * 0.6
    const renewed = await answer(get(AUTH_PATHS.session, session), d)
    expect(renewed.headers.get('set-cookie')).toContain('dt_session=')
    now += SESSION_MS * 0.9
    expect((await answer(get(AUTH_PATHS.session, session), d)).status).toBe(200)
    now += SESSION_MS * 1.1
    expect((await answer(get(AUTH_PATHS.session, session), d)).status).toBe(401)
  })

  it('is closed by sign-out, which another origin cannot ask for', async () => {
    const d = deps()
    const session = await signedIn(d)
    const foreign = await answer(post(AUTH_PATHS.signOut, session, 'https://evil.example'), d)
    expect(foreign.status).toBe(403)
    expect((await answer(get(AUTH_PATHS.session, session), d)).status).toBe(200)
    expect((await answer(post(AUTH_PATHS.signOut, session), d)).status).toBe(204)
    expect((await answer(get(AUTH_PATHS.session, session), d)).status).toBe(401)
  })
})

describe('deleting an account', () => {
  it('removes the account, its sessions, its characters and their pictures', async () => {
    const picture = '00000000-0000-4000-8000-00000000000a.webp'
    const files = memoryStore()
    const d = deps({ portraits: files.store })
    const session = await signedIn(d)
    const who = (r: Request) => identityOf(r, d.sql)
    const body = JSON.stringify({
      id: 'abc12345',
      version: 1,
      updatedAt: 5,
      portrait: { kind: 'upload', key: picture }
    })
    const put = new Request(`${ORIGIN}/api/characters/abc12345`, {
      method: 'PUT',
      headers: { cookie: session, origin: ORIGIN },
      body
    })
    expect((await handleCharacters(put, d.sql, who))?.status).toBe(200)
    const me = await who(put)
    await files.store.put(picture, new ArrayBuffer(1), {
      httpMetadata: { contentType: 'image/webp' },
      customMetadata: { account: me?.accountId ?? '' }
    })
    expect((await answer(post(AUTH_PATHS.deleteAccount, session), d)).status).toBe(204)
    expect(files.has(picture)).toBe(false)
    for (const table of ['accounts', 'sessions', 'characters'])
      expect(await d.sql.all(`select * from ${table}`)).toEqual([])
  })

  /** An account with one character here, and Kith.town beside it. */
  async function withCharacter(kith = fakeKith()) {
    const d = deps({ kith: kith.binding })
    // The stand-in Kith.town can't say whose a Discord is, so it is not there for the sign-in.
    const session = await signedIn({ ...d, kith: undefined })
    const me = await identityOf(get(AUTH_PATHS.session, session), d.sql)
    await d.sql.run(
      "insert into characters (account_id, id, body, updated_at) values (?, 'abc12345', ?, 5)",
      me?.accountId ?? '',
      JSON.stringify({ id: 'abc12345', name: 'Ash' })
    )
    // One deleted before: its row stays, its body empty.
    await d.sql.run(
      "insert into characters (account_id, id, body, updated_at, deleted_at) values (?, 'gone1234', '', 5, 6)",
      me?.accountId ?? ''
    )
    return { d, session, me, kith }
  }

  it('takes its characters off their Kith.town seats, before and after they go', async () => {
    const { d, session, me, kith } = await withCharacter()
    expect((await answer(post(AUTH_PATHS.deleteAccount, session), d)).status).toBe(204)
    const asked = { viewer: me?.discordId, body: { names: ['Ash'] } }
    expect(kith.state.forgotten).toMatchObject([asked, asked])
  })

  it('deletes nothing while Kith.town is away, and says so', async () => {
    const { d, session, kith } = await withCharacter()
    kith.state.up = false
    const res = await answer(post(AUTH_PATHS.deleteAccount, session), d)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ errorMessage: KITH_AWAY })
    expect(await d.sql.all('select id from characters')).toHaveLength(2)
    expect((await answer(get(AUTH_PATHS.session, session), d)).status).toBe(200)
  })

  it('deletes nothing while a campaign it runs can’t come off Kith.town', async () => {
    const { d, session } = await withCharacter()
    const letCampaignsGo = async () => ({ status: 503, message: 'Try again soon.' })
    const res = await answer(post(AUTH_PATHS.deleteAccount, session), { ...d, letCampaignsGo })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      errorMessage: 'Your account was not deleted. Try again soon.'
    })
    expect(await d.sql.all('select id from characters')).toHaveLength(2)
  })
})

describe('exporting an account', () => {
  it('downloads what deleting takes, with no share token or invite in it', async () => {
    const d = deps()
    const session = await signedIn(d)
    const me = await identityOf(get(AUTH_PATHS.session, session), d.sql)
    const id = me?.accountId ?? ''
    const sqlite = (d.sql as unknown as { sqlite: import('bun:sqlite').Database }).sqlite
    const run = (q: string, ...v: (string | number | null)[]) => sqlite.query(q).run(...v)
    run(
      'insert into characters (account_id, id, body, updated_at) values (?, ?, ?, 5)',
      id,
      'abc12345',
      JSON.stringify({ id: 'abc12345', name: 'Ash' })
    )
    run(
      'insert into campaigns (account_id, id, body, updated_at) values (?, ?, ?, 6)',
      id,
      'c1',
      '{}'
    )
    run(
      'insert into character_shares (token, account_id, character_id, created_at) values (?, ?, ?, 7)',
      'secret-share-token',
      id,
      'abc12345'
    )
    run(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
       values ('t1', ?, 'c1', 'secret-invite', 'Night', 'Rae', 8)`,
      id
    )
    run('insert into table_seats (table_id, account_id, joined_at) values (?, ?, 9)', 't1', id)
    run(
      'insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at) values (?, ?, ?, ?, 10)',
      '111',
      '222',
      id,
      'c1'
    )
    run("insert into channels_let_go values (?, 'c1', '333')", id)
    run(
      "insert into feedback (sender, source, kind, text, created_at) values (?, 'site', 'report', 'Broke', 11)",
      me?.discordId ?? ''
    )
    run(
      "insert into kith_off (account_id, campaign_id, kith_campaign_id, off_at) values (?, 'c1', 'k1', 12)",
      id
    )
    run("insert into kith_hidden (account_id, campaign_id, hidden_at) values (?, 'c1', 13)", id)
    run(
      "insert into kith_seat_asks (table_id, account_id, kith_campaign_id, answered_at) values ('t1', ?, 'k1', 14)",
      id
    )
    run(
      "insert into saved_versions (account_id, kind, item_id, body, updated_at, kept_at) values (?, 'campaign', 'c1', '{}', 4, 15)",
      id
    )
    run('insert into kith_linked (account_id, linked_at) values (?, 16)', id)
    run(
      "insert into kith_picks (account_id, kith_campaign_id, campaign_id, name, picked_at) values (?, 'k2', 'c2', 'Salt', 17)",
      id
    )
    const res = await answer(get(AUTH_PATHS.exportAccount, session), d)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-disposition')).toStartWith('attachment; filename="dt-account-')
    const text = await res.text()
    expect(text).not.toContain('secret-share-token')
    expect(text).not.toContain('secret-invite')
    const file = JSON.parse(text) as {
      account: { discordId: string }
      data: Record<string, unknown>
    }
    expect(file.account.discordId).toBe('80351110224678912')
    expect(file.data).toEqual({
      characters: [{ id: 'abc12345', body: { id: 'abc12345', name: 'Ash' }, updatedAt: 5 }],
      campaigns: [{ id: 'c1', body: {}, updatedAt: 6 }],
      sharedCharacters: [{ characterId: 'abc12345', sharedAt: 7 }],
      tablesYouRun: [
        {
          id: 't1',
          campaignId: 'c1',
          name: 'Night',
          gmName: 'Rae',
          createdAt: 8,
          kithCampaignId: null
        }
      ],
      seats: [{ tableId: 't1', joinedAt: 9, pendingCharacter: null }],
      discordChannels: [{ channelId: '111', guildId: '222', campaignId: 'c1', boundAt: 10 }],
      discordChannelsLetGo: [{ channelId: '333', campaignId: 'c1' }],
      campaignsOffKithTown: [{ campaignId: 'c1', kithCampaignId: 'k1', offAt: 12 }],
      campaignsKithSectionHidden: [{ campaignId: 'c1', hiddenAt: 13 }],
      kithSeatAnswers: [{ tableId: 't1', kithCampaignId: 'k1', answeredAt: 14 }],
      kithLinkedAt: 16,
      kithPicks: [{ campaignId: 'c2', kithCampaignId: 'k2', name: 'Salt', pickedAt: 17 }],
      overwrittenVersions: [
        { kind: 'campaign', id: 'c1', body: {}, updatedAt: 4, overwrittenAt: 15 }
      ],
      feedback: [{ kind: 'report', text: 'Broke', page: null, sentAt: 11, issue: null }]
    })
  })

  it('is a 401 signed out', async () => {
    expect((await answer(get(AUTH_PATHS.exportAccount), deps())).status).toBe(401)
  })
})

describe('discordAvatar', () => {
  it('reads an animated avatar as a gif and draws a default otherwise', () => {
    expect(discordAvatar({ id: '1', username: 'a', avatar: 'a_ff' })).toEndWith('/1/a_ff.gif')
    expect(discordAvatar({ id: '1', username: 'a', avatar: 'ff' })).toEndWith('/1/ff.png')
    expect(discordAvatar({ id: '80351110224678912', username: 'a' })).toMatch(
      /embed\/avatars\/\d\.png$/
    )
  })
})

describe('an account made ahead', () => {
  it('is taken over by the first sign-in with its Discord username, and only by it', async () => {
    const d = deps()
    const sqlite = (d.sql as unknown as { sqlite: import('bun:sqlite').Database }).sqlite
    sqlite
      .query(
        `insert into accounts (account_id, discord_id, name, created_at, updated_at)
         values ('acct-ahead', ?, 'rae', 0, 0)`
      )
      .run(waitingFor('Rae'))
    sqlite
      .query(
        "insert into characters (account_id, id, body, updated_at) values ('acct-ahead', 'cal1', '{}', 1)"
      )
      .run()
    const session = await signedIn(d)
    const me = await identityOf(get('/', session), d.sql)
    expect(me?.accountId).toBe('acct-ahead')
    const row = sqlite
      .query("select discord_id, name from accounts where account_id = 'acct-ahead'")
      .get()
    expect(row).toEqual({ discord_id: '80351110224678912', name: 'Rae Voss' })

    // Someone else signing in after makes their own account.
    discordUser = { id: '999', username: 'kit', avatar: null }
    const other = await identityOf(get('/', await signedIn(d)), d.sql)
    expect(other?.accountId).not.toBe('acct-ahead')
  })
})

describe('Sign in with Kith', () => {
  it('sends the visitor to Kith, asking whether they are already signed in there', async () => {
    const res = await answer(
      new Request(`${ORIGIN}${AUTH_PATHS.handOff}?from=kith&sign-in=1&to=%2Fbuild%2F`),
      deps()
    )
    const kith = new URL(res.headers.get('location') ?? '')
    expect(kith.origin + kith.pathname).toBe(KITH.handOff)
    expect(kith.searchParams.get('for')).toBe('duality-town')
    expect(kith.searchParams.get('sign-in')).toBe('here')
  })

  it('keeps the visitor here, told so, while Kith.town isn’t answering', async () => {
    kithWell = false
    const errors = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const start = await answer(
        get(`${AUTH_PATHS.handOff}?from=kith&sign-in=1&to=%2Fbuild%2F`),
        deps()
      )
      expect(start.headers.get('location')).toBe('/sign-in/?to=%2Fbuild%2F')
      expect(cookies(start)).toContain(SIGN_IN_AWAY)
    } finally {
      errors.mockRestore()
    }
  })

  it('marks a sign-in Kith could not finish, so the page can say so', async () => {
    const errors = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const d = deps()
      const start = await answer(get(`${AUTH_PATHS.handOff}?from=kith&sign-in=1&to=%2Fbuild%2F`), d)
      const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
      const back = (query: string) =>
        answer(
          get(
            `${AUTH_PATHS.handOff}?from=kith&sign-in=here&state=${state}&${query}`,
            cookies(start)[0]
          ),
          d
        )
      // The stand-in Kith answers 500 (`beforeEach`).
      const broken = await back(`code=${'a'.repeat(64)}`)
      expect(broken.headers.get('location')).toBe('/sign-in/?to=%2Fbuild%2F')
      expect(cookies(broken)).toContain(SIGN_IN_FAILED)
      // Only signed out there: the sign-in page, and nothing went wrong.
      expect(cookies(await back('none=1'))).not.toContain(SIGN_IN_FAILED)
    } finally {
      errors.mockRestore()
    }
  })

  it('signs a first visitor in where no Discord application is set up (staging)', async () => {
    const d = deps({ discord: undefined })
    const start = await answer(get(`${AUTH_PATHS.handOff}?from=kith&sign-in=1&to=%2Fbuild%2F`), d)
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
    // Kith names a Discord id but no username, which only Discord could give.
    const kith = globalThis.fetch as unknown as { mockImplementation: (f: unknown) => void }
    kith.mockImplementation(async () =>
      Response.json({ account: crypto.randomUUID(), discordId: '80351110224678912', name: 'Rae' })
    )
    const back = await answer(
      get(
        `${AUTH_PATHS.handOff}?from=kith&sign-in=here&state=${state}&code=${'a'.repeat(64)}`,
        cookies(start)[0]
      ),
      d
    )
    expect(back.headers.get('location')).toBe('/build/')
    const session = cookies(back).find(c => c.startsWith('dt_session=')) ?? ''
    expect((await identityOf(get('/', session), d.sql))?.name).toBe('Rae')
  })

  it('signed out here, asks nothing of Kith.town’s own session: another account can be chosen', async () => {
    const d = deps()
    const left = cookies(await answer(post(AUTH_PATHS.signOut, await signedIn(d)), d))
      .filter(c => !c.endsWith('='))
      .join('; ')
    const go = async (query: string) =>
      (
        await answer(get(`${AUTH_PATHS.handOff}?from=kith${query}&to=%2Fbuild%2F`, left), d)
      ).headers.get('location')
    expect(await go('&sign-in=1')).toBe('/sign-in/?to=%2Fbuild%2F')
    expect(await go('')).toBe('/build/')
  })

  it('gives no passes: Kith is the only site that does', async () => {
    const res = await answer(
      new Request(
        `${ORIGIN}${AUTH_PATHS.handOff}?for=kith&state=${'S'.repeat(22)}&challenge=${'a'.repeat(64)}`
      ),
      deps()
    )
    expect(res.status).toBe(404)
  })
})

describe('signInFor', () => {
  it('is Sign in with Kith on duality.town, Discord elsewhere', () => {
    expect(signInFor('/feedback/', SITE_HOST)).toBe(
      `${AUTH_PATHS.handOff}?from=kith&sign-in=1&to=%2Ffeedback%2F`
    )
    expect(signInFor('/feedback/', 'localhost')).toBe(`${AUTH_PATHS.signIn}?to=%2Ffeedback%2F`)
  })
})
