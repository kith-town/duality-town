import { describe, expect, it } from 'bun:test'
import { FOR_ACCOUNT } from '../../lib/auth/paths'
import type { Identity } from '../auth/index'
import {
  CHARACTERS_PATH,
  type CharactersAnswer,
  handleCharacters,
  MAX_BODY_BYTES
} from '../characters'
import { testSql } from './db'

/** An account's saved characters (`src/server/characters.ts`). */

const ORIGIN = 'https://duality.town'
const RAE: Identity = {
  accountId: 'acct-rae',
  discordId: '1',
  name: 'Rae',
  avatarUrl: null,
  admin: false
}
const KIT: Identity = {
  accountId: 'acct-kit',
  discordId: '2',
  name: 'Kit',
  avatarUrl: null,
  admin: false
}

function table() {
  const sql = testSql()
  for (const who of [RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(who.accountId, who.discordId)
  const call = async (
    who: Identity | null,
    method: string,
    path = '',
    body?: unknown,
    origin = ORIGIN
  ) => {
    const res = await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}${path}`, {
        method,
        headers: { origin },
        body:
          body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
      }),
      sql,
      async () => who,
      1000
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const listed = async (who: Identity) =>
    (await (await call(who, 'GET')).json()) as CharactersAnswer
  return { call, listed, sql }
}

const sheet = (id: string, updatedAt: number, name = 'Marlowe') => ({
  id,
  version: 1,
  updatedAt,
  name
})

describe('saved characters', () => {
  it('are refused when the page asks for an account that is not signed in any more', async () => {
    const { listed } = table()
    const res = await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}/abc12345`, {
        method: 'PUT',
        headers: { origin: ORIGIN, [FOR_ACCOUNT]: RAE.accountId },
        body: JSON.stringify(sheet('abc12345', 1))
      }),
      testSql(),
      async () => KIT,
      1000
    )
    expect(res?.status).toBe(409)
    expect((await listed(KIT)).characters).toEqual([])
  })

  it('are nobody’s without a session', async () => {
    const { call } = table()
    expect((await call(null, 'GET')).status).toBe(401)
    expect((await call(null, 'PUT', '/abc12345', sheet('abc12345', 1))).status).toBe(401)
  })

  it('are saved whole and listed back to their account alone', async () => {
    const { call, listed } = table()
    expect((await call(RAE, 'PUT', '/abc12345/', sheet('abc12345', 1))).status).toBe(200)
    expect(await listed(RAE)).toEqual({ characters: [sheet('abc12345', 1)], deleted: [] })
    expect(await listed(KIT)).toEqual({ characters: [], deleted: [] })
  })

  it('keep the newest edit: a stale save is answered with the one kept', async () => {
    const { call, listed } = table()
    await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 20, 'Newer'))
    const stale = await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 10, 'Older'))
    expect((await stale.json()) as unknown).toEqual(sheet('abc12345', 20, 'Newer'))
    expect((await listed(RAE)).characters).toEqual([sheet('abc12345', 20, 'Newer')])
  })

  it('keep a newer edit that lands while an older one is being saved', async () => {
    const { call, listed, sql } = table()
    await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 10))
    const { first } = sql
    let landed = false
    sql.first = async (query, ...bindings) => {
      const row = await first(query, ...bindings)
      if (!landed && query.startsWith('select id, body')) {
        landed = true
        await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 30, 'Newer'))
      }
      return row as never
    }
    const late = await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 20, 'Older'))
    expect((await late.json()) as unknown).toEqual(sheet('abc12345', 30, 'Newer'))
    expect((await listed(RAE)).characters).toEqual([sheet('abc12345', 30, 'Newer')])
  })

  it('stay deleted on every device once deleted on one', async () => {
    const { call, listed } = table()
    await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 1))
    expect((await call(RAE, 'DELETE', '/abc12345')).status).toBe(204)
    expect(await listed(RAE)).toEqual({ characters: [], deleted: ['abc12345'] })
    expect((await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 99))).status).toBe(410)
  })

  it('refuse what is not a character, is someone else’s id, or is too large', async () => {
    const { call } = table()
    expect((await call(RAE, 'PUT', '/abc12345', 'not json')).status).toBe(400)
    expect((await call(RAE, 'PUT', '/abc12345', sheet('other123', 1))).status).toBe(400)
    expect(
      (await call(RAE, 'PUT', '/abc12345', { id: 'abc12345', version: 2, updatedAt: 1 })).status
    ).toBe(400)
    const big = { ...sheet('abc12345', 1), notes: 'x'.repeat(MAX_BODY_BYTES) }
    expect((await call(RAE, 'PUT', '/abc12345', big)).status).toBe(413)
    expect((await call(RAE, 'PUT', '/..%2Fx', sheet('abc12345', 1))).status).toBe(404)
  })

  it('refuse a write from another origin', async () => {
    const { call } = table()
    const res = await call(RAE, 'PUT', '/abc12345', sheet('abc12345', 1), 'https://evil.example')
    expect(res.status).toBe(403)
  })
})
