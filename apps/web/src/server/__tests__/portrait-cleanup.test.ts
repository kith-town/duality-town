import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { portraitKeys } from '../portraits'
import { memoryStore } from './bucket'
import { testSql } from './db'

/** Pictures no character holds any more are deleted (`dropPortraits`, `src/server/portraits.ts`). */

const ORIGIN = 'https://duality.town'
const RAE: Identity = {
  accountId: 'acct-rae',
  discordId: '1',
  name: 'Rae',
  avatarUrl: null,
  admin: false,
}
const KIT: Identity = {
  accountId: 'acct-kit',
  discordId: '2',
  name: 'Kit',
  avatarUrl: null,
  admin: false,
}
const A = '00000000-0000-4000-8000-00000000000a.webp'
const B = '00000000-0000-4000-8000-00000000000b.webp'

function setup(files: Record<string, string>) {
  const sql = testSql()
  for (const who of [RAE, KIT])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(who.accountId, who.discordId)
  const { store, has } = memoryStore(files)
  let clock = 0
  const call = async (who: Identity, method: string, id: string, body?: unknown) =>
    (await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}/${id}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      sql,
      async () => who,
      1000,
      store,
    )) as Response
  const save = (who: Identity, id: string, key: string | null) =>
    call(who, 'PUT', id, {
      id,
      version: 1,
      updatedAt: ++clock,
      portrait: key ? { kind: 'upload', key } : null,
    })
  return { call, save, has }
}

describe('picture clean-up', () => {
  it('deletes the old picture when a save replaces it, and when the character is deleted', async () => {
    const { call, save, has } = setup({ [A]: RAE.accountId, [B]: RAE.accountId })
    await save(RAE, 'abc12345', A)
    await save(RAE, 'abc12345', B)
    expect(has(A)).toBe(false)
    expect(has(B)).toBe(true)
    expect((await call(RAE, 'DELETE', 'abc12345')).status).toBe(204)
    expect(has(B)).toBe(false)
  })

  it('keeps a picture another of the account’s characters still names', async () => {
    const { save, has } = setup({ [A]: RAE.accountId })
    await save(RAE, 'abc12345', A)
    await save(RAE, 'def67890', A)
    await save(RAE, 'abc12345', null)
    expect(has(A)).toBe(true)
  })

  it('never deletes a file another account uploaded', async () => {
    const { save, has } = setup({ [A]: KIT.accountId })
    await save(RAE, 'abc12345', A)
    await save(RAE, 'abc12345', null)
    expect(has(A)).toBe(true)
  })

  it('reads the key from a saved body, and nothing from anything else', () => {
    expect(portraitKeys(JSON.stringify({ portrait: { kind: 'upload', key: A } }))).toEqual([A])
    expect(portraitKeys(JSON.stringify({ portrait: { kind: 'local' } }))).toEqual([])
    expect(portraitKeys(JSON.stringify({ portrait: { kind: 'upload', key: '../x' } }))).toEqual([])
    expect(portraitKeys('not json')).toEqual([])
    expect(portraitKeys('')).toEqual([])
  })
})
