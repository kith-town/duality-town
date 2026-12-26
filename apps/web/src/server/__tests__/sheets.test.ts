import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { handleSheets, SHEETS_PATH } from '../sheets'
import { testSql } from './db'

/** A saved character as anyone reads it (`src/server/sheets.ts`). */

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
  const read = async (id: string, method = 'GET') => {
    const res = await handleSheets(new Request(`${ORIGIN}${SHEETS_PATH}/${id}/`, { method }), sql)
    if (res === null) throw new Error('no answer')
    return res
  }
  const body = async (res: Response | Promise<Response>) => (await (await res).json()) as object
  return { call, read, body }
}

const sheet = (id: string, updatedAt: number) => ({
  id,
  version: 1,
  updatedAt,
  name: 'Marlowe',
  play: { hp: 2, notes: 'owes Fen three gold' }
})

describe('a sheet read by anyone', () => {
  it('follows the owner’s saves, without the notes, and is only read', async () => {
    const { call, read, body } = table()
    expect((await read('abcd')).status).toBe(404)
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    const res = await read('abcd')
    expect(res.status).toBe(200)
    expect(await body(res)).toEqual({ ...sheet('abcd', 5), play: { hp: 2, notes: '' } })
    await call(RAE, 'PUT', '/abcd', { ...sheet('abcd', 9), name: 'Marlowe the Bold' })
    expect(await body(read('abcd'))).toMatchObject({ name: 'Marlowe the Bold' })
    expect((await read('abcd', 'PUT')).status).toBe(405)
  })

  it('homebrew is read as numbers, without the words its player wrote', async () => {
    const { call, read } = table()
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
    const text = await (await read('abcd')).text()
    expect(text).not.toMatch(/Storm Saber|Swift|hums/)
    expect(JSON.parse(text).play.bonuses).toEqual([{ id: 'b', stat: 'evasion', value: 1, why: '' }])
    expect(JSON.parse(text).homebrew.weapons[0]).toEqual({
      ...blade,
      name: 'Homebrew weapon',
      feature: { name: 'Homebrew', text: '+1 to Evasion' }
    })
  })

  it('goes with the character', async () => {
    const { call, read } = table()
    await call(RAE, 'PUT', '/abcd', sheet('abcd', 5))
    await call(RAE, 'DELETE', '/abcd')
    expect((await read('abcd')).status).toBe(404)
  })
})
