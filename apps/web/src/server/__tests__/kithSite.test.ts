import { describe, expect, it } from 'bun:test'
import type { ProvisionCall } from 'kithtown/kith/worker'
import { waitingFor } from 'kithtown/worker/auth'
import { adopt, ProvisionRefusal, provision, seat, seated, siteAccount } from '../kithSite'
import { unseat } from '../kithUnseat'
import type { TableRoomStub, TableRooms } from '../tables'
import { MAX_SEATS } from '../tables'
import { testSql } from './db'

/** Kith's door in (`src/server/kithSite.ts`): a table made on Kith, made here too. */

const INPUT = {
  discordId: '111111111111111111',
  name: 'Morgan',
  avatarUrl: null,
  kithCampaignId: 'hollow-crown',
  campaignName: 'The Hollow Crown'
} satisfies ProvisionCall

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

  it('refuses what is not a Discord account or a Kith table, making nothing', async () => {
    const { sql, rooms } = world()
    await expect(provision(sql, rooms, { ...INPUT, discordId: 'nope' })).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    await expect(
      provision(sql, rooms, { ...INPUT, kithCampaignId: 'not a/table' })
    ).rejects.toBeInstanceOf(ProvisionRefusal)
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

  it('refuses a nameless campaign, and keeps no avatar that is not https', async () => {
    const { sql, rooms } = world()
    await expect(provision(sql, rooms, { ...INPUT, campaignName: '  ' })).rejects.toThrow(
      'A campaign needs a name'
    )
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

  it('refuses a table its GM took off Kith.town, and provisioning it again makes nothing', async () => {
    const { sql, rooms } = world()
    const made = await alone(sql)
    const owner = async (tableId: string) =>
      (await sql.first<{ owner_id: string; campaign_id: string }>(
        'select owner_id, campaign_id from live_tables where id = ?',
        tableId
      )) ?? { owner_id: '', campaign_id: '' }
    const mine = await owner(made.tableId)
    await sql.run(
      'insert into kith_off (account_id, campaign_id, kith_campaign_id, off_at) values (?, ?, null, 1)',
      mine.owner_id,
      mine.campaign_id
    )
    await expect(adopt(sql, input(made.campaignId))).rejects.toThrow(
      'Its GM took that campaign off Kith.town'
    )
    expect(await linkOf(sql, made.tableId)).toBeNull()
    const kithMade = await provision(sql, rooms, INPUT)
    const theirs = await owner(kithMade.tableId)
    await sql.run(
      'insert into kith_off (account_id, campaign_id, kith_campaign_id, off_at) values (?, ?, ?, 1)',
      theirs.owner_id,
      theirs.campaign_id,
      INPUT.kithCampaignId
    )
    await sql.run('update live_tables set kith_campaign_id = null where id = ?', kithMade.tableId)
    await expect(provision(sql, rooms, INPUT)).rejects.toThrow(
      'Its GM took that campaign off Kith.town'
    )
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

  it('refuses someone else, a deleted campaign or one with no table, and what is not an id', async () => {
    const { sql } = world()
    const made = await alone(sql)
    const ok = input(made.campaignId)
    const gone = 'They no longer run that campaign, or it has no table'
    await expect(adopt(sql, { ...ok, discordId: '222222222222222222' })).rejects.toThrow(gone)
    await expect(adopt(sql, { ...ok, discordId: 'nope' })).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(adopt(sql, { ...ok, kithCampaignId: 'a b' })).rejects.toThrow(
      /Not a Kith(\.town)? (table|campaign)/
    )
    await expect(adopt(sql, { ...ok, campaignId: '' })).rejects.toThrow('Not a campaign')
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
    expect(await siteAccount(sql, undefined)).toEqual({ held: false, url: page })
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

describe('seat', () => {
  const PLAYER = {
    discordId: '333333333333333333',
    username: 'riley',
    name: 'Riley',
    avatarUrl: null,
    kithCampaignId: INPUT.kithCampaignId,
    gm: INPUT.discordId
  }

  function seatingWorld() {
    const { sql, rooms } = world()
    const sat: { table: string; player: unknown }[] = []
    const seating: TableRooms = id =>
      ({
        ...rooms(id),
        seat: async (player: unknown) => {
          sat.push({ table: id, player })
        }
      }) as unknown as TableRoomStub
    return { sql, rooms: seating, sat }
  }

  it('seats a player on the table linked to the Kith table, making their account', async () => {
    const { sql, rooms, sat } = seatingWorld()
    const made = await provision(sql, rooms, INPUT)
    const answer = await seat(sql, rooms, PLAYER, 7000)
    const account = await sql.first<{ account_id: string; name: string }>(
      'select account_id, name from accounts where discord_id = ?',
      PLAYER.discordId
    )
    expect(account?.name).toBe('Riley')
    expect(await sql.all('select table_id, account_id, joined_at from table_seats')).toEqual([
      { table_id: made.tableId, account_id: account?.account_id, joined_at: 7000 }
    ])
    expect(sat).toEqual([
      { table: made.tableId, player: { accountId: account?.account_id, name: 'Riley' } }
    ])
    expect(answer).toEqual({
      campaignId: made.campaignId,
      tableId: made.tableId,
      url: `https://duality.town/campaigns/t/${made.tableId}/`
    })
    expect(await seated(sql, PLAYER)).toEqual({ seated: true, gm: INPUT.discordId })
  })

  it('finds a person by both their accounts here, tied to Kith and on Discord', async () => {
    const { sql, rooms } = seatingWorld()
    const made = await provision(sql, rooms, INPUT)
    await seat(sql, rooms, { ...PLAYER, gm: INPUT.discordId })
    // The same player, signed in through Kith before they had Discord: a second account.
    await sql.run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-k', null, 'kith:k-p', 'Riley', 1, 1)"
    )
    const both = { ...PLAYER, accountId: 'k-p', gm: INPUT.discordId }
    expect(await seated(sql, both)).toEqual({ seated: true, gm: INPUT.discordId })
    // Seated already under one of their accounts: not a second seat.
    expect((await seat(sql, rooms, both)).tableId).toBe(made.tableId)
    expect(await sql.all('select account_id from table_seats')).toHaveLength(1)
    // The GM likewise, by both: the table found, not a second one made.
    await sql.run(
      "insert into accounts (account_id, discord_id, central_id, name, created_at, updated_at) values ('u-g', null, 'kith:k-g', 'Morgan', 1, 1)"
    )
    expect(await provision(sql, rooms, { ...INPUT, accountId: 'k-g' })).toEqual(made)
    expect(await sql.all('select id from live_tables')).toHaveLength(1)
  })

  it('seats somebody without Discord, as Kith names them, under a GM without Discord', async () => {
    const { sql, rooms } = seatingWorld()
    const made = await provision(sql, rooms, { ...INPUT, discordId: 'account:k-gm' })
    const gm = await sql.first<{ central_id: string; discord_id: string | null }>(
      'select central_id, discord_id from accounts a join live_tables t on t.owner_id = a.account_id'
    )
    expect(gm).toEqual({ central_id: 'kith:k-gm', discord_id: null })
    const riley = { ...PLAYER, discordId: 'account:k-riley', gm: 'account:k-gm' }
    expect((await seat(sql, rooms, riley)).tableId).toBe(made.tableId)
    expect(await seated(sql, riley)).toEqual({ seated: true, gm: 'account:k-gm' })
    // Riley attached Discord on Kith since: Kith names it beside their account.
    const attached = {
      ...riley,
      accountId: 'k-riley',
      discordId: undefined,
      attachedDiscord: PLAYER.discordId
    }
    expect(await seated(sql, attached)).toEqual({ seated: true, gm: 'account:k-gm' })
    await seat(sql, rooms, attached)
    const seats = await sql.all('select account_id from table_seats')
    expect(seats).toHaveLength(1)
  })

  it('seats nobody twice, and leaves the GM at the head of the table', async () => {
    const { sql, rooms } = seatingWorld()
    await provision(sql, rooms, INPUT)
    await seat(sql, rooms, PLAYER, 1)
    await seat(sql, rooms, PLAYER, 2)
    expect(await sql.all('select joined_at from table_seats')).toEqual([{ joined_at: 1 }])
    const gm = await seat(sql, rooms, { ...PLAYER, discordId: INPUT.discordId })
    expect(gm.url).toBe(`https://duality.town/campaigns/g/${gm.campaignId}/`)
    expect(await sql.all('select 1 from table_seats')).toHaveLength(1)
    expect(await seated(sql, { ...PLAYER, discordId: INPUT.discordId })).toEqual({
      seated: false,
      gm: INPUT.discordId
    })
  })

  it('refuses when nothing here is linked, its campaign was deleted, or the table is full', async () => {
    const { sql, rooms } = seatingWorld()
    const none = 'linked to that Kith table'
    await expect(seat(sql, rooms, PLAYER)).rejects.toThrow(none)
    expect(await seated(sql, PLAYER)).toEqual({ seated: false, gm: null })
    const made = await provision(sql, rooms, INPUT)
    for (let i = 0; i < MAX_SEATS; i++)
      await seat(sql, rooms, { ...PLAYER, discordId: `4${String(i).padStart(17, '0')}` })
    await expect(seat(sql, rooms, PLAYER)).rejects.toThrow(`at most`)
    expect(
      await sql.first('select 1 from accounts where discord_id = ?', PLAYER.discordId)
    ).toBeNull()
    const gm = await seat(sql, rooms, { ...PLAYER, discordId: INPUT.discordId })
    expect(gm.url).toBe(`https://duality.town/campaigns/g/${gm.campaignId}/`)
    await expect(seat(sql, rooms, PLAYER)).rejects.toBeInstanceOf(ProvisionRefusal)
    await sql.run('update campaigns set deleted_at = 1 where id = ?', made.campaignId)
    await expect(seat(sql, rooms, PLAYER)).rejects.toThrow(none)
    await expect(seat(sql, rooms, { ...PLAYER, discordId: 'x' })).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(seat(sql, rooms, { ...PLAYER, kithCampaignId: 'a b' })).rejects.toThrow(
      'Not a Kith table'
    )
  })

  it('refuses unless the table’s GM here is the one Kith checked', async () => {
    const { sql, rooms } = seatingWorld()
    await provision(sql, rooms, INPUT)
    await expect(seat(sql, rooms, { ...PLAYER, gm: '999999999999999999' })).rejects.toThrow(
      'No campaign of that GM here'
    )
    await expect(seat(sql, rooms, { ...PLAYER, gm: undefined as never })).rejects.toThrow(
      'not the one Kith checked'
    )
    expect(await sql.all('select 1 from table_seats')).toHaveLength(0)
  })

  it('takes the GM’s table made first when they link two of theirs, as provision answers', async () => {
    const { sql, rooms } = seatingWorld()
    const made = await provision(sql, rooms, INPUT)
    const row = await sql.first<Record<string, unknown>>(
      'select * from live_tables where id = ?',
      made.tableId
    )
    await sql.run(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at, kith_campaign_id)
       values ('second00', ?, 'other', 'inv2', 'B', 'Morgan', 99999999999999, ?)`,
      String(row?.owner_id),
      INPUT.kithCampaignId
    )
    expect((await seat(sql, rooms, PLAYER)).tableId).toBe(made.tableId)
  })

  it('seats on the table of the GM Kith checked when two GMs here link the Kith table', async () => {
    const { sql, rooms } = seatingWorld()
    const first = await provision(sql, rooms, INPUT, 1)
    const later = await provision(sql, rooms, { ...INPUT, discordId: '555555555555555555' }, 2)
    // Kith asks first: the GM who linked it last is the one it checks.
    expect(await seated(sql, PLAYER)).toEqual({ seated: false, gm: '555555555555555555' })
    expect((await seat(sql, rooms, { ...PLAYER, gm: '555555555555555555' })).tableId).toBe(
      later.tableId
    )
    expect((await seat(sql, rooms, PLAYER)).tableId).toBe(first.tableId)
  })

  it('takes back the seat written here when the table’s room refuses it', async () => {
    const { sql, rooms } = seatingWorld()
    await provision(sql, rooms, INPUT)
    const failing: TableRooms = id =>
      ({
        ...rooms(id),
        seat: async () => {
          throw new Error('room away')
        },
        unseat: async () => undefined
      }) as unknown as TableRoomStub
    await expect(seat(sql, failing, PLAYER)).rejects.toThrow('room away')
    expect(await sql.all('select 1 from table_seats')).toHaveLength(0)
  })

  it('keeps a removal the GM made here, until the table’s own invite brings them back', async () => {
    const { sql, rooms } = seatingWorld()
    const made = await provision(sql, rooms, INPUT)
    await seat(sql, rooms, PLAYER)
    const account = await sql.first<{ account_id: string }>(
      'select account_id from accounts where discord_id = ?',
      PLAYER.discordId
    )
    await sql.run('delete from table_seats')
    await sql.run(
      'insert into seat_removals (table_id, account_id, removed_at) values (?, ?, 1)',
      made.tableId,
      String(account?.account_id)
    )
    await expect(seat(sql, rooms, PLAYER)).rejects.toThrow('The GM took them off')
    expect(await sql.all('select 1 from table_seats')).toHaveLength(0)
  })

  it('seats nobody who left here, until an invite they followed since', async () => {
    const { sql, rooms } = seatingWorld()
    const made = await provision(sql, rooms, INPUT)
    await seat(sql, rooms, PLAYER, 1000)
    await sql.run(
      `insert into seat_leaves (table_id, account_id, kith_campaign_id, left_at)
       select table_id, account_id, ?, 60500 from table_seats`,
      INPUT.kithCampaignId
    )
    await sql.run('delete from table_seats')
    await expect(seat(sql, rooms, PLAYER)).rejects.toThrow('They left that table here')
    await expect(seat(sql, rooms, { ...PLAYER, invitedAt: 59 })).rejects.toThrow('They left')
    expect(await sql.all('select 1 from table_seats')).toHaveLength(0)
    expect((await seat(sql, rooms, { ...PLAYER, invitedAt: 61 })).tableId).toBe(made.tableId)
    expect(await sql.all('select 1 from seat_leaves')).toHaveLength(0)
  })

  it('takes a player who left on Kith off the table, but not from a seat taken since', async () => {
    const { sql, rooms } = seatingWorld()
    await provision(sql, rooms, INPUT)
    const seats = () => sql.all('select joined_at from table_seats')
    // Nobody seated is fine already, and no account is made for them.
    expect(await unseat(sql, rooms, { ...PLAYER, leftAt: 5 })).toEqual({})
    expect(
      await sql.first('select 1 from accounts where discord_id = ?', PLAYER.discordId)
    ).toBeNull()
    await seat(sql, rooms, PLAYER, 9000)
    await unseat(sql, rooms, { ...PLAYER, leftAt: 8 })
    expect(await seats()).toHaveLength(1)
    await expect(
      unseat(sql, rooms, { ...PLAYER, gm: '999999999999999999', leftAt: 9 })
    ).rejects.toThrow('No campaign of that GM here')
    // The room away: the seat stays, for Kith to ask again.
    const failing: TableRooms = id =>
      ({
        ...rooms(id),
        unseat: async () => {
          throw new Error('room away')
        }
      }) as unknown as TableRoomStub
    await expect(unseat(sql, failing, { ...PLAYER, leftAt: 9 })).rejects.toThrow('room away')
    expect(await seats()).toEqual([{ joined_at: 9000 }])
    const out: string[] = []
    const room: TableRooms = id =>
      ({ ...rooms(id), unseat: async (a: string) => void out.push(a) }) as unknown as TableRoomStub
    expect(await unseat(sql, room, { ...PLAYER, leftAt: 9 })).toEqual({})
    expect(out).toHaveLength(1)
    expect(await seats()).toEqual([])
    // No removal is kept: Kith may seat them again.
    await seat(sql, rooms, PLAYER)
    expect(await seats()).toHaveLength(1)
  })
})
