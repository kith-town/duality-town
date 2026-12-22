import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { testDatabase } from 'kithtown/worker/d1/testing'
import { botStore } from '../botStore'
import type { TableRooms } from '../tables'

const MIGRATIONS = join(import.meta.dir, '../../../migrations')

function seeded() {
  const db = testDatabase({ migrations: MIGRATIONS })
  db.sqlite.run(
    "insert into accounts (account_id, discord_id, name, avatar_url, email, created_at, updated_at) values ('acc', 'discord-1', 'Ana', null, null, 0, 0)"
  )
  db.sqlite.run('insert into characters values (?, ?, ?, ?, ?)', [
    'acc',
    'old',
    '{"id":"old"}',
    1,
    null
  ])
  db.sqlite.run('insert into characters values (?, ?, ?, ?, ?)', [
    'acc',
    'new',
    '{"id":"new"}',
    5,
    null
  ])
  db.sqlite.run('insert into characters values (?, ?, ?, ?, ?)', ['acc', 'gone', '{}', 9, 9])
  db.sqlite.run('insert into campaigns values (?, ?, ?, ?, ?)', [
    'acc',
    'g1',
    '{"fear":1}',
    3,
    null
  ])
  return { db, store: botStore(db) }
}

describe('the bot’s store (BotGateway)', () => {
  test('finds the account a Discord is attached to at Kith.town', async () => {
    const { db } = seeded()
    db.sqlite.run("update accounts set discord_id = null, central_id = 'kith:k-ana'")
    const asked: unknown[] = []
    const says = (answer: () => Promise<Response>) => ({
      fetch: async (request: Request) => {
        asked.push(await request.json())
        return answer()
      }
    })
    const of = (account: string | null) => says(async () => Response.json({ account }))
    const found = await botStore(db, undefined, of('k-ana')).account('discord-1')
    expect(found).toEqual({ accountId: 'acc', name: 'Ana' })
    expect(asked).toEqual([{ discordId: 'discord-1' }])
    // Attached to nobody, or to somebody who has never been here.
    expect(await botStore(db, undefined, of(null)).account('discord-1')).toBeNull()
    expect(await botStore(db, undefined, of('k-ben')).account('discord-1')).toBeNull()
    // Kith.town away: nobody is told they have no account; the bot says to try again.
    const away = says(() => Promise.reject(new Error('away')))
    await expect(botStore(db, undefined, away).account('discord-1')).rejects.toThrow('away')
  })

  test('finds the account by Discord id, and its live rows newest first', async () => {
    const { store } = seeded()
    expect(await store.account('discord-1')).toEqual({ accountId: 'acc', name: 'Ana' })
    expect(await store.account('nobody')).toBeNull()
    expect((await store.characters('acc')).map(c => c.id)).toEqual(['new', 'old'])
    expect(await store.campaign('acc', 'g1')).toEqual({
      id: 'g1',
      body: '{"fear":1}',
      updatedAt: 3
    })
    expect(await store.campaign('acc', 'nope')).toBeNull()
  })

  test('a write lands only on the row as it was read', async () => {
    const { db, store } = seeded()
    const write = { accountId: 'acc', id: 'new', body: '{"id":"new","x":1}', updatedAt: 6 }
    expect(await store.saveCharacter({ ...write, ifAt: 4 })).toBe(false)
    expect(await store.saveCharacter({ ...write, ifAt: 5 })).toBe(true)
    const row = db.sqlite.query("select body, updated_at from characters where id = 'new'").get()
    expect(row).toEqual({ body: '{"id":"new","x":1}', updated_at: 6 })
    expect(
      await store.saveCharacter({ ...write, id: 'gone', ifAt: 9 }),
      'a deleted character is never written'
    ).toBe(false)
    expect(
      await store.saveCampaign({
        accountId: 'acc',
        id: 'g1',
        body: '{"fear":2}',
        updatedAt: 4,
        ifAt: 3
      })
    ).toBe(true)
  })

  test('tells the campaign’s live table the Fear it saved, and saves even when it can’t', async () => {
    const { db } = seeded()
    db.sqlite.run(
      "insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at) values ('t1', 'acc', 'g1', 'inv', 'G', 'Ana', 0)"
    )
    const heard: [string, number][] = []
    const rooms = ((id: string) => ({
      addFear: async (fear: number) => {
        heard.push([id, fear])
        if (fear === 1) throw new Error('no room')
      }
    })) as unknown as TableRooms
    const store = botStore(db, rooms)
    const write = { accountId: 'acc', id: 'g1', body: '{"fear":4}', updatedAt: 4, ifAt: 3 }
    expect(await store.saveCampaign(write)).toBe(true)
    expect(await store.saveCampaign({ ...write, body: '{"fear":9}' }), 'an old read').toBe(false)
    expect(await store.saveCampaign({ ...write, body: '{"fear":5}', updatedAt: 5, ifAt: 4 })).toBe(
      true
    )
    expect(heard).toEqual([
      ['t1', 3],
      ['t1', 1]
    ])
  })

  test('a channel let go is kept as such for its campaign, until bound there again', async () => {
    const { db, store } = seeded()
    const letGo = () => db.sqlite.query('select * from channels_let_go').all()
    const b = { channelId: 'ch', guildId: 'gu', accountId: 'acc', campaignId: 'g1' }
    await store.bind(b)
    await store.unbind('ch')
    expect(letGo()).toEqual([{ account_id: 'acc', campaign_id: 'g1', channel_id: 'ch' }])
    await store.bind({ ...b, campaignId: 'g2' })
    expect(letGo()).toHaveLength(1)
    await store.bind(b)
    expect(letGo()).toEqual([])
  })

  test('binds, rebinds and unbinds a channel', async () => {
    const { store } = seeded()
    expect(await store.binding('ch')).toBeNull()
    const b = { channelId: 'ch', guildId: 'gu', accountId: 'acc', campaignId: 'g1' }
    expect(await store.bind(b)).toBe(true)
    expect(await store.bind({ ...b, campaignId: 'g2' })).toBe(true)
    expect(await store.binding('ch')).toEqual({
      channelId: 'ch',
      accountId: 'acc',
      campaignId: 'g2'
    })
    await store.unbind('ch')
    expect(await store.binding('ch')).toBeNull()
  })

  test('a note from the bot waits in the feedback desk', async () => {
    const { db, store } = seeded()
    expect(
      await store.feedback({ sender: 'discord-1', kind: 'report', text: 'The dice are loaded.' })
    ).toBeNull()
    expect(await store.feedback({ sender: 'discord-1', kind: 'report', text: 'no' })).toBe('short')
    expect(db.sqlite.query('select sender, source from feedback').all()).toEqual([
      { sender: 'discord-1', source: 'bot' }
    ])
  })
})
