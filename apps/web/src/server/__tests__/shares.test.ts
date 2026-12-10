import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { handleShared, newToken, SHARED_PATH } from '../shares'
import { testSql } from './db'

/** Read-only links to a saved character (`src/server/shares.ts`). */

const ORIGIN = 'https://duality.town'
const RAE: Identity = { accountId: 'acct-rae', discordId: '1', name: 'Rae', avatarUrl: null }
const KIT: Identity = { accountId: 'acct-kit', discordId: '2', name: 'Kit', avatarUrl: null }

function table() {
  const sql = testSql()
  for (const who of [RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(who.accountId, who.discordId)
  const call = async (who: Identity | null, method: string, path: string, body?: unknown) => {
    const res = await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      sql,
      async () => who,
      1000,
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const read = async (token: string, method = 'GET') => {
    const res = await handleShared(
      new Request(`${ORIGIN}${SHARED_PATH}/${token}/`, { method }),
      sql,
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const share = async (who: Identity, id: string) =>
    ((await (await call(who, 'POST', `/${id}/share`)).json()) as { token: string }).token
  const body = async (res: Response | Promise<Response>) => (await (await res).json()) as object
  return { call, read, share, body }
}

const sheet = (id: string, updatedAt: number) => ({
  id,
  version: 1,
  updatedAt,
  name: 'Marlowe',
  play: { hp: 2, notes: 'owes Fen three gold' },
})

describe('shared sheets', () => {
  it('tokens are 22 url-safe characters, never the same twice', () => {
    const a = newToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(newToken()).not.toBe(a)
  })

  it('a link needs a session and a saved character', async () => {
    const { call } = table()
    expect((await call(null, 'POST', '/abcd/share')).status).toBe(401)
    expect((await call(RAE, 'POST', '/abcd/share')).status).toBe(409)
    expect((await call(RAE, 'POST', '/ABCD!/share')).status).toBe(404)
  })

  it('anyone with the link reads the saved sheet, without its notes', async () => {
    const { call, read, share, body } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const token = await share(RAE, 'abcd')
    expect(await share(RAE, 'abcd')).toBe(token)
    const res = await read(token)
    expect(res.status).toBe(200)
    expect(await body(res)).toEqual({ ...sheet('abcd', 5), play: { hp: 2, notes: '' } })
    // It follows the owner's later saves.
    await call(RAE, 'PUT', '/abcd', { ...sheet('abcd', 9), name: 'Marlowe the Bold' })
    expect(((await (await read(token)).json()) as { name: string }).name).toBe('Marlowe the Bold')
    expect((await read(token, 'PUT')).status).toBe(405)
  })

  it('the owner sees the link; nobody else can stop it', async () => {
    const { call, read, share, body } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token: null, private: false })
    const token = await share(RAE, 'abcd')
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token, private: false })
    expect(await body(call(KIT, 'GET', '/abcd/share'))).toEqual({ token: null, private: false })
    await call(KIT, 'DELETE', '/abcd/share')
    expect((await read(token)).status).toBe(200)
  })

  it('stopping, or deleting the character, ends the link', async () => {
    const { call, read, share } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const first = await share(RAE, 'abcd')
    expect((await call(RAE, 'DELETE', '/abcd/share')).status).toBe(204)
    expect((await read(first)).status).toBe(404)
    const second = await share(RAE, 'abcd')
    expect(second).not.toBe(first)
    await call(RAE, 'DELETE', '/abcd')
    expect((await read(second)).status).toBe(404)
    expect((await read('not-a-token')).status).toBe(404)
  })

  it('a private character shows nothing to anyone, and the same link comes back', async () => {
    const { call, read, share, body } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const token = await share(RAE, 'abcd')
    const hide = (who: Identity, value: unknown) =>
      call(who, 'PATCH', '/abcd/share', { private: value })
    expect(await body(hide(RAE, true))).toEqual({ token, private: true })
    expect((await read(token)).status).toBe(404)
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token, private: true })
    // Sharing again does not make it public; only the owner's choice does.
    expect(await body(call(RAE, 'POST', '/abcd/share'))).toEqual({ token, private: true })
    expect((await read(token)).status).toBe(404)
    // Someone else's choice changes nothing of Rae's.
    await hide(KIT, false)
    expect((await read(token)).status).toBe(404)
    expect(await body(hide(RAE, false))).toEqual({ token, private: false })
    expect((await read(token)).status).toBe(200)
    expect((await hide(RAE, 'yes')).status).toBe(400)
  })

  it('a character can be made private before it has a link', async () => {
    const { call, read, body } = table()
    expect((await call(RAE, 'PATCH', '/abcd/share', { private: true })).status).toBe(409)
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const made = (await body(call(RAE, 'PATCH', '/abcd/share', { private: true }))) as {
      token: string
      private: boolean
    }
    expect(made.private).toBe(true)
    expect((await read(made.token)).status).toBe(404)
  })
})
