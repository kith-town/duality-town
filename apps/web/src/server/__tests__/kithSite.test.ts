import { describe, expect, it } from 'bun:test'
import { waitingFor } from 'kithtown/worker/auth'
import { type ProvisionInput, ProvisionRefusal, provision } from '../kithSite'
import type { TableRoomStub, TableRooms } from '../tables'
import { testSql } from './db'

/** Kith's door in (`src/server/kithSite.ts`): a table made on Kith, made here too. */

const INPUT: ProvisionInput = {
  discordId: '111111111111111111',
  name: 'Morgan',
  avatarUrl: null,
  kithCampaignId: 'hollow-crown',
  campaignName: 'The Hollow Crown',
}

function world() {
  const sql = testSql()
  const opened: { table: string; init: unknown; players: unknown }[] = []
  const rooms: TableRooms = (id) =>
    ({
      ensure: async (init: unknown, players: unknown) => {
        opened.push({ table: id, init, players })
      },
    }) as unknown as TableRoomStub
  return { sql, rooms, opened }
}

describe('provision', () => {
  it('makes the GM an account, a campaign named for the Kith table and its linked table', async () => {
    const { sql, rooms, opened } = world()
    const made = await provision(sql, rooms, INPUT, 5000)

    const account = await sql.first<{ account_id: string; name: string }>(
      'select account_id, name from accounts where discord_id = ?',
      INPUT.discordId,
    )
    expect(account?.name).toBe('Morgan')
    const campaign = await sql.first<{ body: string; account_id: string }>(
      'select body, account_id from campaigns where id = ?',
      made.campaignId,
    )
    expect(campaign?.account_id).toBe(account?.account_id ?? '')
    const body = JSON.parse(campaign?.body ?? '{}')
    expect(body).toMatchObject({ version: 1, id: made.campaignId, name: 'The Hollow Crown' })
    expect(body.updatedAt).toBe(5000)

    const table = await sql.first<Record<string, unknown>>(
      'select * from live_tables where id = ?',
      made.tableId,
    )
    expect(table).toMatchObject({
      owner_id: account?.account_id,
      campaign_id: made.campaignId,
      name: 'The Hollow Crown',
      gm_name: 'Morgan',
      kith_campaign_id: 'hollow-crown',
    })
    expect(opened).toEqual([
      {
        table: made.tableId,
        init: {
          id: made.tableId,
          gm: { accountId: account?.account_id, name: 'Morgan' },
          name: 'The Hollow Crown',
          fear: 0,
          countdowns: [],
        },
        players: [],
      },
    ])
    expect(made.url).toBe(`https://duality.town/campaigns/g/${made.campaignId}/`)
  })

  it('uses the account the GM already signs in to, and leaves its name as it is', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('acct-gm', ?, 'Morgan R', 0, 0)",
      )
      .run(INPUT.discordId)
    const made = await provision(sql, rooms, INPUT)
    const table = await sql.first<{ owner_id: string }>(
      'select owner_id from live_tables where id = ?',
      made.tableId,
    )
    expect(table?.owner_id).toBe('acct-gm')
    const account = await sql.first<{ name: string }>(
      "select name from accounts where account_id = 'acct-gm'",
    )
    expect(account?.name).toBe('Morgan R')
    const accounts = await sql.first<{ n: number }>('select count(*) as n from accounts')
    expect(accounts?.n).toBe(1)
  })

  it('answers the same campaign when asked twice for one Kith table', async () => {
    const { sql, rooms } = world()
    const first = await provision(sql, rooms, INPUT)
    const again = await provision(sql, rooms, { ...INPUT, campaignName: 'Renamed' })
    expect(again).toEqual(first)
    const campaigns = await sql.first<{ n: number }>('select count(*) as n from campaigns')
    expect(campaigns?.n).toBe(1)
  })

  it('refuses what is not a Discord account or a Kith table, making nothing', async () => {
    const { sql, rooms } = world()
    await expect(provision(sql, rooms, { ...INPUT, discordId: 'nope' })).rejects.toBeInstanceOf(
      ProvisionRefusal,
    )
    await expect(
      provision(sql, rooms, { ...INPUT, kithCampaignId: 'not a/table' }),
    ).rejects.toBeInstanceOf(ProvisionRefusal)
    const accounts = await sql.first<{ n: number }>('select count(*) as n from accounts')
    expect(accounts?.n).toBe(0)
  })

  it('refuses an account already holding as many campaigns as it may', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)",
      )
      .run(INPUT.discordId)
    for (let i = 0; i < 100; i++)
      sql.sqlite
        .query(
          "insert into campaigns (account_id, id, body, updated_at) values ('acct-gm', ?, '{}', 0)",
        )
        .run(`c-${i}`)
    await expect(provision(sql, rooms, INPUT)).rejects.toThrow('100 campaigns at most')
  })

  it('makes a new campaign when the GM deleted the one made before, and unlinks the old table', async () => {
    const { sql, rooms } = world()
    const first = await provision(sql, rooms, INPUT)
    await sql.run('update campaigns set deleted_at = 1 where id = ?', first.campaignId)
    const again = await provision(sql, rooms, INPUT)
    expect(again.campaignId).not.toBe(first.campaignId)
    const old = await sql.first<{ kith_campaign_id: string | null }>(
      'select kith_campaign_id from live_tables where id = ?',
      first.tableId,
    )
    expect(old?.kith_campaign_id).toBeNull()
  })

  it('never writes the campaign of a table the GM linked themselves', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)",
      )
      .run(INPUT.discordId)
    // Linked on the table's own page; its campaign lives on the GM's device, not saved here yet.
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
         values ('t-own', 'acct-gm', 'mine1234', 'invite-invite-invite', 'Mine', 'Morgan', 1, ?)`,
      )
      .run(INPUT.kithCampaignId)
    const made = await provision(sql, rooms, INPUT)
    expect(made).toEqual({
      campaignId: 'mine1234',
      tableId: 't-own',
      url: 'https://duality.town/campaigns/g/mine1234/',
    })
    const campaigns = await sql.first<{ n: number }>('select count(*) as n from campaigns')
    expect(campaigns?.n).toBe(0)
  })

  it('takes over the account made ahead for the GM’s username, as sign-in would', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-ahead', ?, 0, 0)",
      )
      .run(waitingFor('morgan'))
    const made = await provision(sql, rooms, { ...INPUT, username: 'morgan' })
    const table = await sql.first<{ owner_id: string }>(
      'select owner_id from live_tables where id = ?',
      made.tableId,
    )
    expect(table?.owner_id).toBe('acct-ahead')
    const claimed = await sql.first<{ discord_id: string }>(
      "select discord_id from accounts where account_id = 'acct-ahead'",
    )
    expect(claimed?.discord_id).toBe(INPUT.discordId)
    // Asked again without the username, the same account answers.
    expect(await provision(sql, rooms, INPUT)).toEqual(made)
  })

  it('makes one campaign for two calls at once', async () => {
    const { sql, rooms } = world()
    const [a, b] = await Promise.all([provision(sql, rooms, INPUT), provision(sql, rooms, INPUT)])
    expect(a).toEqual(b)
    const tables = await sql.first<{ n: number }>('select count(*) as n from live_tables')
    expect(tables?.n).toBe(1)
    const kept = await sql.all<{ deleted_at: number | null }>('select deleted_at from campaigns')
    expect(kept.filter((c) => c.deleted_at === null)).toHaveLength(1)
  })

  it('makes a new campaign when the GM deleted every campaign linked to the Kith table', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)",
      )
      .run(INPUT.discordId)
    for (const id of ['aaaa1111', 'bbbb2222']) {
      sql.sqlite
        .query(
          "insert into campaigns (account_id, id, body, updated_at, deleted_at) values ('acct-gm', ?, '', 1, 1)",
        )
        .run(id)
      sql.sqlite
        .query(
          `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
           values (?, 'acct-gm', ?, ?, 'Old', 'Morgan', 1, ?)`,
        )
        .run(`t-${id}`, id, `invite-${id}-invite`, INPUT.kithCampaignId)
    }
    const made = await provision(sql, rooms, INPUT)
    expect(['aaaa1111', 'bbbb2222']).not.toContain(made.campaignId)
  })

  it('leaves no live campaign when making its table fails', async () => {
    const { sql, rooms } = world()
    const failing = {
      ...sql,
      run: async (query: string, ...bindings: (string | number | null)[]) => {
        if (query.includes('insert into live_tables')) throw new Error('D1 away')
        return sql.run(query, ...bindings)
      },
    }
    await expect(provision(failing, rooms, INPUT)).rejects.toThrow('D1 away')
    const live = await sql.first<{ n: number }>(
      'select count(*) as n from campaigns where deleted_at is null',
    )
    expect(live?.n).toBe(0)
  })

  it('refuses a nameless campaign, and keeps no avatar that is not https', async () => {
    const { sql, rooms } = world()
    await expect(provision(sql, rooms, { ...INPUT, campaignName: '  ' })).rejects.toThrow(
      'A campaign needs a name',
    )
    await provision(sql, rooms, { ...INPUT, avatarUrl: 'javascript:alert(1)' })
    const account = await sql.first<{ avatar_url: string | null }>(
      'select avatar_url from accounts',
    )
    expect(account?.avatar_url).toBeNull()
  })

  it('names a nameless GM as a table does', async () => {
    const { sql, rooms } = world()
    const made = await provision(sql, rooms, { ...INPUT, name: '  ' })
    const table = await sql.first<{ gm_name: string }>(
      'select gm_name from live_tables where id = ?',
      made.tableId,
    )
    expect(table?.gm_name).toBe('Someone')
  })
})
