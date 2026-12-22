import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { CAMPAIGNS_PATH, type CampaignsAnswer, handleCampaigns, MAX_BODY_BYTES } from '../campaigns'
import type { TableRoomStub } from '../tables'
import { testSql } from './db'

/** An account's saved campaigns (`src/server/campaigns.ts`). */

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
  const closed: string[] = []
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
    const res = await handleCampaigns(
      new Request(`${ORIGIN}${CAMPAIGNS_PATH}${path}`, {
        method,
        headers: { origin },
        body:
          body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
      }),
      sql,
      async () => who,
      id => ({ close: async () => void closed.push(id) }) as unknown as TableRoomStub,
      1000
    )
    if (res === null) throw new Error('no answer')
    return res
  }
  const listed = async (who: Identity) => (await (await call(who, 'GET')).json()) as CampaignsAnswer
  return { call, listed, sql, closed }
}

const camp = (id: string, updatedAt: number, name = 'Marlowe') => ({
  id,
  version: 1,
  updatedAt,
  name
})

describe('saved campaigns', () => {
  it('close their table when deleted, and no other', async () => {
    const { call, sql, closed } = table()
    for (const [id, owner, campaign] of [
      ['t-rae', RAE, 'abc12345'],
      ['t-rae-2', RAE, 'other123'],
      ['t-kit', KIT, 'abc12345']
    ] as const) {
      await sql.run(
        'insert into live_tables (id, owner_id, campaign_id, invite, created_at) values (?, ?, ?, ?, 0)',
        id,
        owner.accountId,
        campaign,
        `invite-${id}`
      )
      await sql.run(
        'insert into table_seats (table_id, account_id, joined_at) values (?, ?, 0)',
        id,
        owner === RAE ? KIT.accountId : RAE.accountId
      )
    }
    expect((await call(RAE, 'DELETE', '/abc12345')).status).toBe(204)
    expect(closed).toEqual(['t-rae'])
    expect(await sql.all('select id from live_tables order by id')).toEqual([
      { id: 't-kit' },
      { id: 't-rae-2' }
    ])
    expect(await sql.all('select table_id from table_seats order by table_id')).toEqual([
      { table_id: 't-kit' },
      { table_id: 't-rae-2' }
    ])
  })

  it('are nobody’s without a session', async () => {
    const { call } = table()
    expect((await call(null, 'GET')).status).toBe(401)
    expect((await call(null, 'PUT', '/abc12345', camp('abc12345', 1))).status).toBe(401)
  })

  it('are saved whole and listed back to their account alone', async () => {
    const { call, listed } = table()
    expect((await call(RAE, 'PUT', '/abc12345/', camp('abc12345', 1))).status).toBe(200)
    expect(await listed(RAE)).toEqual({ campaigns: [camp('abc12345', 1)], deleted: [] })
    expect(await listed(KIT)).toEqual({ campaigns: [], deleted: [] })
  })

  it('keep the newest edit: a stale save is answered with the one kept', async () => {
    const { call, listed } = table()
    await call(RAE, 'PUT', '/abc12345', camp('abc12345', 20, 'Newer'))
    const stale = await call(RAE, 'PUT', '/abc12345', camp('abc12345', 10, 'Older'))
    expect((await stale.json()) as unknown).toEqual(camp('abc12345', 20, 'Newer'))
    expect((await listed(RAE)).campaigns).toEqual([camp('abc12345', 20, 'Newer')])
  })

  it('stay deleted on every device once deleted on one', async () => {
    const { call, listed } = table()
    await call(RAE, 'PUT', '/abc12345', camp('abc12345', 1))
    expect((await call(RAE, 'DELETE', '/abc12345')).status).toBe(204)
    expect(await listed(RAE)).toEqual({ campaigns: [], deleted: ['abc12345'] })
    expect((await call(RAE, 'PUT', '/abc12345', camp('abc12345', 99))).status).toBe(410)
  })

  it('refuse what is not a campaign, is someone else’s id, or is too large', async () => {
    const { call } = table()
    expect((await call(RAE, 'PUT', '/abc12345', 'not json')).status).toBe(400)
    expect((await call(RAE, 'PUT', '/abc12345', camp('other123', 1))).status).toBe(400)
    expect(
      (await call(RAE, 'PUT', '/abc12345', { id: 'abc12345', version: 2, updatedAt: 1 })).status
    ).toBe(400)
    const big = { ...camp('abc12345', 1), notes: 'x'.repeat(MAX_BODY_BYTES) }
    expect((await call(RAE, 'PUT', '/abc12345', big)).status).toBe(413)
    expect((await call(RAE, 'PUT', '/..%2Fx', camp('abc12345', 1))).status).toBe(404)
  })

  it('refuse a write from another origin', async () => {
    const { call } = table()
    const res = await call(RAE, 'PUT', '/abc12345', camp('abc12345', 1), 'https://evil.example')
    expect(res.status).toBe(403)
  })
})
