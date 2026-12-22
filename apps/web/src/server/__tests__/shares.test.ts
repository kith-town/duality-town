import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { handleShared, SHARED_PATH } from '../shares'
import { testSql } from './db'

/** Read-only links to a saved character (`src/server/shares.ts`). */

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
  const call = async (who: Identity | null, method: string, path: string, body?: unknown) => {
    const res = await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      sql,
      async () => who,
      1000
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const read = async (token: string, method = 'GET') => {
    const res = await handleShared(
      new Request(`${ORIGIN}${SHARED_PATH}/${token}/`, { method }),
      sql
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const share = async (who: Identity, id: string) =>
    ((await (await call(who, 'POST', `/${id}/share`)).json()) as { token: string }).token
  const body = async (res: Response | Promise<Response>) => (await (await res).json()) as object
  return { call, read, share, body, sql }
}

const sheet = (id: string, updatedAt: number) => ({
  id,
  version: 1,
  updatedAt,
  name: 'Marlowe',
  play: { hp: 2, notes: 'owes Fen three gold' }
})

describe('shared sheets', () => {
  it('a link needs a session and a saved character', async () => {
    const { call } = table()
    expect((await call(null, 'POST', '/abcd/share')).status).toBe(401)
    expect((await call(RAE, 'POST', '/abcd/share')).status).toBe(409)
    expect((await call(RAE, 'POST', '/ABCD!/share')).status).toBe(404)
  })

  it('a link to a character no longer saved is dropped, not handed back', async () => {
    const { call, read, share, body, sql } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const token = await share(RAE, 'abcd')
    await sql.run("update characters set deleted_at = 1 where id = 'abcd'")
    expect((await call(RAE, 'POST', '/abcd/share')).status).toBe(409)
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token: null })
    expect((await read(token)).status).toBe(404)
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

  it('homebrew is read as numbers, without the words its player wrote', async () => {
    const { call, read, share } = table()
    const blade = {
      slug: 'own:a',
      name: 'Storm Saber',
      damage: { dice: 'd8+2' },
      feature: { name: 'Swift', text: 'The storm hums. +1 to Evasion' }
    }
    const body = {
      ...sheet('abcd', 5),
      play: { hp: 2, bonuses: [{ id: 'b', stat: 'evasion', value: 1, why: 'Storm Saber oath' }] },
      homebrew: { weapons: [blade], armor: [] }
    }
    await call(RAE, 'PUT', '/abcd', body)
    const text = await (await read(await share(RAE, 'abcd'))).text()
    expect(text).not.toMatch(/Storm Saber|Swift|hums/)
    expect(JSON.parse(text).play.bonuses).toEqual([{ id: 'b', stat: 'evasion', value: 1, why: '' }])
    expect(JSON.parse(text).homebrew.weapons[0]).toEqual({
      ...blade,
      name: 'Homebrew weapon',
      feature: { name: 'Homebrew', text: '+1 to Evasion' }
    })
  })

  it('the owner sees the link; nobody else can stop it', async () => {
    const { call, read, share, body } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token: null })
    const token = await share(RAE, 'abcd')
    expect(await body(call(RAE, 'GET', '/abcd/share'))).toEqual({ token })
    expect(await body(call(KIT, 'GET', '/abcd/share'))).toEqual({ token: null })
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
})
