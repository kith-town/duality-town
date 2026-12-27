import { describe, expect, it } from 'bun:test'
import { waitingFor } from 'kithtown/worker/auth'
import { link } from '../kithLink'
import * as kithSite from '../kithSite'
import { ProvisionRefusal, siteAccount } from '../kithSite'
import type { TableRoomStub, TableRooms } from '../tables'
import { testSql } from './db'

/** Kith's campaigns, made or linked here (`src/server/kithSite.ts`). */

const INPUT = {
  discordId: '111111111111111111',
  name: 'Morgan',
  avatarUrl: null,
  kithCampaignId: 'hollow-crown',
  campaignName: 'The Hollow Crown'
}

type Sql = ReturnType<typeof testSql>
type Person = { discordId?: string; accountId?: string; username?: string }
type Asked = Omit<typeof INPUT, 'avatarUrl'> & { avatarUrl: string | null } & Person

/** Kith asking for a campaign here, for `INPUT`'s GM. */
const provision = (
  sql: Sql,
  rooms: TableRooms,
  { kithCampaignId, campaignName, ...gm }: Asked,
  now?: number
) =>
  kithSite.provision(
    sql,
    rooms,
    { gm: { person: 'k1', ...gm }, name: campaignName, kithCampaignId },
    now
  )

/** Kith linking a campaign here, as its GM. */
const adopt = (
  sql: Sql,
  { discordId, ...ids }: { discordId: string; campaignId: string; kithCampaignId: string }
) => kithSite.adopt(sql, { names: [discordId], ...ids })

function world() {
  const sql = testSql()
  const opened: { table: string; init: unknown; players: unknown }[] = []
  const rooms: TableRooms = id =>
    ({
      ensure: async (init: unknown, players: unknown) => {
        opened.push({ table: id, init, players })
      }
    }) as unknown as TableRoomStub
  return { sql, rooms, opened }
}

describe('provision', () => {
  it('makes the GM an account, a campaign named for the Kith table and its linked table', async () => {
    const { sql, rooms, opened } = world()
    const made = await provision(sql, rooms, INPUT, 5000)

    const account = await sql.first<{ account_id: string; name: string }>(
      'select account_id, name from accounts where discord_id = ?',
      INPUT.discordId
    )
    expect(account?.name).toBe('Morgan')
    const campaign = await sql.first<{ body: string; account_id: string }>(
      'select body, account_id from campaigns where id = ?',
      made.campaignId
    )
    expect(campaign?.account_id).toBe(account?.account_id ?? '')
    const body = JSON.parse(campaign?.body ?? '{}')
    expect(body).toMatchObject({ version: 1, id: made.campaignId, name: 'The Hollow Crown' })
    expect(body.updatedAt).toBe(5000)

    const table = await sql.first<Record<string, unknown>>(
      'select * from live_tables where id = ?',
      made.tableId
    )
    expect(table).toMatchObject({
      owner_id: account?.account_id,
      campaign_id: made.campaignId,
      name: 'The Hollow Crown',
      gm_name: 'Morgan',
      kith_campaign_id: 'hollow-crown'
    })
    expect(opened).toEqual([
      {
        table: made.tableId,
        init: {
          id: made.tableId,
          gm: { accountId: account?.account_id, name: 'Morgan' },
          name: 'The Hollow Crown',
          fear: 0,
          countdowns: []
        },
        players: []
      }
    ])
    expect(made.url).toBe(`https://duality.town/campaigns/g/${made.campaignId}/`)
  })

  it('uses the account the GM already signs in to, and leaves its name as it is', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('acct-gm', ?, 'Morgan R', 0, 0)"
      )
      .run(INPUT.discordId)
    const made = await provision(sql, rooms, INPUT)
    const table = await sql.first<{ owner_id: string }>(
      'select owner_id from live_tables where id = ?',
      made.tableId
    )
    expect(table?.owner_id).toBe('acct-gm')
    const account = await sql.first<{ name: string }>(
      "select name from accounts where account_id = 'acct-gm'"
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

  it('finds the GM by either of their accounts here, tied to Kith and on Discord', async () => {
    const { sql, rooms } = world()
    const made = await provision(sql, rooms, INPUT)
    // The same GM, signed in through Kith before they had Discord: a second account.
    await sql.run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-g', null, 'kith:k-g', 'Morgan', 1, 1)"
    )
    expect(await provision(sql, rooms, { ...INPUT, accountId: 'k-g' })).toEqual(made)
    expect(await sql.all('select id from live_tables')).toHaveLength(1)
  })

  it('refuses what is not a Discord account or a Kith table, making nothing', async () => {
    const { sql, rooms } = world()
    await expect(provision(sql, rooms, { ...INPUT, discordId: 'nope' })).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    const ask = { gm: { person: 'k1', ...INPUT }, name: 'Crown', kithCampaignId: 'crown' }
    for (const ill of [{ kithCampaignId: 'not a/table' }, { name: '  ' }, { siteCampaignId: '' }])
      await expect(link(sql, rooms, { ...ask, ...ill })).rejects.toThrow('Not a Kith.town campaign')
    const accounts = await sql.first<{ n: number }>('select count(*) as n from accounts')
    expect(accounts?.n).toBe(0)
  })

  it('refuses an account already holding as many campaigns as it may', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)"
      )
      .run(INPUT.discordId)
    for (let i = 0; i < 100; i++)
      sql.sqlite
        .query(
          "insert into campaigns (account_id, id, body, updated_at) values ('acct-gm', ?, '{}', 0)"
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
      first.tableId
    )
    expect(old?.kith_campaign_id).toBeNull()
  })

  it('never writes the campaign of a table the GM linked themselves', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)"
      )
      .run(INPUT.discordId)
    // Linked on the table's own page; its campaign lives on the GM's device, not saved here yet.
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
         values ('t-own', 'acct-gm', 'mine1234', 'invite-invite-invite', 'Mine', 'Morgan', 1, ?)`
      )
      .run(INPUT.kithCampaignId)
    const made = await provision(sql, rooms, INPUT)
    expect(made).toEqual({
      campaignId: 'mine1234',
      tableId: 't-own',
      url: 'https://duality.town/campaigns/g/mine1234/'
    })
    const campaigns = await sql.first<{ n: number }>('select count(*) as n from campaigns')
    expect(campaigns?.n).toBe(0)
  })

  it('takes over the account made ahead for the GM’s username, as sign-in would', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-ahead', ?, 0, 0)"
      )
      .run(waitingFor('morgan'))
    const made = await provision(sql, rooms, { ...INPUT, username: 'morgan' })
    const table = await sql.first<{ owner_id: string }>(
      'select owner_id from live_tables where id = ?',
      made.tableId
    )
    expect(table?.owner_id).toBe('acct-ahead')
    const claimed = await sql.first<{ discord_id: string }>(
      "select discord_id from accounts where account_id = 'acct-ahead'"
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
    expect(kept.filter(c => c.deleted_at === null)).toHaveLength(1)
  })

  it('makes a new campaign when the GM deleted every campaign linked to the Kith table', async () => {
    const { sql, rooms } = world()
    sql.sqlite
      .query(
        "insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-gm', ?, 0, 0)"
      )
      .run(INPUT.discordId)
    for (const id of ['aaaa1111', 'bbbb2222']) {
      sql.sqlite
        .query(
          "insert into campaigns (account_id, id, body, updated_at, deleted_at) values ('acct-gm', ?, '', 1, 1)"
        )
        .run(id)
      sql.sqlite
        .query(
          `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
           values (?, 'acct-gm', ?, ?, 'Old', 'Morgan', 1, ?)`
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
      }
    }
    await expect(provision(failing, rooms, INPUT)).rejects.toThrow('D1 away')
    const live = await sql.first<{ n: number }>(
      'select count(*) as n from campaigns where deleted_at is null'
    )
    expect(live?.n).toBe(0)
  })

  it('keeps no avatar that is not theirs on Discord', async () => {
    const { sql, rooms } = world()
    await provision(sql, rooms, { ...INPUT, avatarUrl: 'javascript:alert(1)' })
    const account = await sql.first<{ avatar_url: string | null }>(
      'select avatar_url from accounts'
    )
    expect(account?.avatar_url).toBeNull()
  })

  it('names a nameless GM as a table does', async () => {
    const { sql, rooms } = world()
    const made = await provision(sql, rooms, { ...INPUT, name: '  ' })
    const table = await sql.first<{ gm_name: string }>(
      'select gm_name from live_tables where id = ?',
      made.tableId
    )
    expect(table?.gm_name).toBe('Someone')
  })
})

describe('adopt', () => {
  /** A campaign Morgan made here alone, with its live table. */
  async function alone(sql: ReturnType<typeof testSql>, kith = 'scratch') {
    const made = await provision(sql, world().rooms, { ...INPUT, kithCampaignId: kith })
    await sql.run('update live_tables set kith_campaign_id = null where id = ?', made.tableId)
    return made
  }
  const linkOf = async (sql: ReturnType<typeof testSql>, tableId: string) =>
    (
      await sql.first<{ kith_campaign_id: string | null }>(
        'select kith_campaign_id from live_tables where id = ?',
        tableId
      )
    )?.kith_campaign_id
  const input = (campaignId: string, kithCampaignId = 'k') => ({
    discordId: INPUT.discordId,
    campaignId,
    kithCampaignId
  })

  it('links the GM’s campaign to the Kith table and answers its address; again, the same', async () => {
    const { sql } = world()
    const made = await alone(sql)
    expect(await adopt(sql, input(made.campaignId))).toEqual({ ...made })
    expect(await adopt(sql, input(made.campaignId))).toEqual({ ...made })
    expect(await linkOf(sql, made.tableId)).toBe('k')
  })

  it('never moves a table linked to another Kith table', async () => {
    const { sql } = world()
    const made = await provision(sql, world().rooms, INPUT)
    await expect(adopt(sql, input(made.campaignId))).rejects.toThrow(
      'That campaign or Kith.town table is linked to another'
    )
    expect(await linkOf(sql, made.tableId)).toBe('hollow-crown')
  })

  it('never links a second table to a Kith table another holds', async () => {
    const { sql } = world()
    const made = await alone(sql)
    const other = await provision(sql, world().rooms, { ...INPUT, kithCampaignId: 'k' })
    await expect(adopt(sql, input(made.campaignId))).rejects.toThrow(
      'That campaign or Kith.town table is linked to another'
    )
    expect(await linkOf(sql, made.tableId)).toBeNull()
    expect(await linkOf(sql, other.tableId)).toBe('k')
  })

  it('takes the Kith table from a table whose campaign was deleted', async () => {
    const { sql } = world()
    const made = await alone(sql)
    const gone = await provision(sql, world().rooms, { ...INPUT, kithCampaignId: 'k' })
    await sql.run('update campaigns set deleted_at = 1 where id = ?', gone.campaignId)
    expect((await adopt(sql, input(made.campaignId))).tableId).toBe(made.tableId)
    expect(await linkOf(sql, gone.tableId)).toBeNull()
  })

  it('takes a campaign kept only on the GM’s device as theirs', async () => {
    const { sql } = world()
    const made = await alone(sql)
    await sql.run('delete from campaigns')
    expect((await adopt(sql, input(made.campaignId))).tableId).toBe(made.tableId)
  })

  it('refuses someone else, a deleted campaign or one with no table', async () => {
    const { sql } = world()
    const made = await alone(sql)
    const ok = input(made.campaignId)
    const gone = 'They no longer run that campaign, or it has no table'
    await expect(adopt(sql, { ...ok, discordId: '222222222222222222' })).rejects.toThrow(gone)
    await sql.run('update campaigns set deleted_at = 1')
    await expect(adopt(sql, ok)).rejects.toThrow(gone)
    await sql.run('update campaigns set deleted_at = null')
    await sql.run('delete from live_tables')
    await expect(adopt(sql, ok)).rejects.toThrow(gone)
  })
})

describe('siteAccount', () => {
  it('says whether a Discord id has an account here, and where it is managed', async () => {
    const { sql, rooms } = world()
    await provision(sql, rooms, INPUT)
    const page = 'https://duality.town/account/'
    expect(await siteAccount(sql, { discordId: INPUT.discordId })).toEqual({
      held: true,
      url: page
    })
    expect(await siteAccount(sql, { discordId: '222222222222222222' })).toEqual({
      held: false,
      url: page
    })
    expect(await siteAccount(sql, {})).toEqual({ held: false, url: page })
  })

  it('finds somebody without Discord by their Kith account, with a Discord or not', async () => {
    const { sql, rooms } = world()
    await provision(sql, rooms, { ...INPUT, discordId: 'account:k-gm' })
    const page = 'https://duality.town/account/'
    expect(await siteAccount(sql, { discordId: 'account:k-gm' })).toEqual({ held: true, url: page })
    expect(await siteAccount(sql, { accountId: 'k-gm', discordId: '222222222222222222' })).toEqual({
      held: true,
      url: page
    })
    // An account here with neither Discord nor a tie: Kith's names never reach it.
    await sql.run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-3', null, null, 'Sam', 1, 1)"
    )
    expect(await siteAccount(sql, { discordId: 'account:u-3' })).toEqual({ held: false, url: page })
    await expect(provision(sql, rooms, { ...INPUT, discordId: 'account:u-3' })).rejects.toThrow(
      'Not a Kith.town account'
    )
  })
})
