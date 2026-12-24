import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import type { Identity } from 'kithtown/worker/auth'
import { testDatabase } from 'kithtown/worker/d1/testing'
import { dropFeedbackOf, handleFeedback, publicPage, sweepFeedback } from '../feedback'

const MIGRATIONS = join(import.meta.dir, '../../../migrations')
const ANA: Identity = {
  accountId: 'acct-ana',
  discordId: '123456789012345678',
  name: 'Ana',
  avatarUrl: null,
  admin: false
}

const post = (body: unknown, path = '/api/feedback/') =>
  new Request(`https://duality.town${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://duality.town' },
    body: JSON.stringify(body)
  })

describe('POST /api/feedback/', () => {
  test('a signed-in note waits for the sweep, with the page it came from', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    const res = await handleFeedback(
      post({ kind: 'report', text: 'The sheet forgets my armor.', page: '/build/' }),
      db,
      async () => ANA
    )
    expect(res?.status).toBe(200)
    expect(db.sqlite.query('select sender, source, kind, page from feedback').get()).toEqual({
      sender: ANA.discordId,
      source: 'site',
      kind: 'report',
      page: '/build/'
    })
  })
  test('signed out, it asks for sign-in and keeps nothing', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    const res = await handleFeedback(post({ text: 'A long enough idea' }), db, async () => null)
    expect(res?.status).toBe(401)
    expect(db.sqlite.query('select count(*) as n from feedback').get()).toEqual({ n: 0 })
  })
  test('a short note is refused, and only a site path is kept as the page', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    const short = await handleFeedback(post({ text: 'hi' }), db, async () => ANA)
    expect(short?.status).toBe(422)
    await handleFeedback(
      post({ text: 'A long enough idea', page: 'https://evil.example/' }),
      db,
      async () => ANA
    )
    expect(db.sqlite.query('select page from feedback').get()).toEqual({ page: null })
  })
  test('another site cannot send one in a player’s name', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    const forged = new Request('https://duality.town/api/feedback/', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: 'https://evil.example' },
      body: JSON.stringify({ text: 'A long enough idea' })
    })
    expect((await handleFeedback(forged, db, async () => ANA))?.status).toBe(403)
  })
  test('a private address is never named in the email', () => {
    expect(publicPage('/campaigns/join/AbCdEf0123/')).toBe('/campaigns/')
    expect(publicPage('/build/c/abc123/')).toBe('/build/')
    expect(publicPage('/join/AbCdEf0123/')).toBeNull()
    expect(publicPage('/classes/bard/?x=1')).toBe('/classes/bard/')
  })
  test('other paths are not its own', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    expect(await handleFeedback(post({}, '/api/other/'), db, async () => ANA)).toBeNull()
  })
  test('the sweep emails a note to feedback@duality.town with no name on it, staging marked', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    await handleFeedback(post({ text: 'A long enough idea' }), db, async () => ANA)
    const sent: unknown[] = []
    const EMAIL = { send: async (mail: unknown) => void sent.push(mail) }
    expect((await sweepFeedback({ SHARED: db, EMAIL, SITE_ENV: 'staging' })).sent).toBe(1)
    expect(sent).toMatchObject([
      { to: 'feedback@duality.town', subject: '[staging] Suggestion: A long enough idea' }
    ])
    expect(JSON.stringify(sent)).not.toContain(ANA.discordId)
  })
  test('without the email binding the sweep sends nothing, and a leaving account takes its notes', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    await handleFeedback(post({ text: 'A long enough idea' }), db, async () => ANA)
    expect((await sweepFeedback({ SHARED: db })).sent).toBe(0)
    await dropFeedbackOf(db, ANA)
    expect(db.sqlite.query('select count(*) as n from feedback').get()).toEqual({ n: 0 })
  })
})
