import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RelayBinding } from 'kithtown/bot/relay'
import type { Countdown } from '../../campaigns/encounter'
import { newsChannels, postMoments, postRoll, rollsChannel } from '../table/moments'
import { TableLogic } from '../table/room'
import { roomSql, testSql } from './db'

/** A live table's moments, for its campaign's bound channel (`src/server/table/moments.ts`). */

const clock: Countdown = {
  id: 'cd1',
  name: 'The bridge burns',
  kind: 'standard',
  start: 2,
  value: 1,
  loop: false,
  triggered: 0
}

function opened(): TableLogic {
  const room = new TableLogic(roomSql())
  room.open({
    id: 't1',
    gm: { accountId: 'gm', name: 'Morgan' },
    name: 'Marlowe',
    fear: 0,
    countdowns: [clock]
  })
  room.seat({ accountId: 'rae', name: 'Rae' }, 1)
  return room
}

describe('a table room’s moments', () => {
  it('a session started, unnumbered (the campaign’s log numbers them)', () => {
    expect(opened().takeMoments('gm', { type: 'session' })).toEqual(['A session started'])
  })

  it('a countdown that triggered, and nothing for one that only ticked', () => {
    const room = opened()
    const send = (countdowns: Countdown[]) => {
      const moments = room.takeMoments('gm', { type: 'countdowns', countdowns })
      room.apply('gm', { type: 'countdowns', countdowns })
      return moments
    }
    expect(send([{ ...clock, value: 0 }])).toEqual([])
    expect(send([{ ...clock, value: 0, triggered: 1 }])).toEqual([
      'Countdown triggered: The bridge burns'
    ])
    expect(send([{ ...clock, id: 'cd2', triggered: 3 }])).toEqual([])
  })

  it('a trigger posts once, though a stale browser puts the old count back', () => {
    const room = opened()
    const send = (triggered: number) => {
      const countdowns = [{ ...clock, triggered }]
      const moments = room.takeMoments('gm', { type: 'countdowns', countdowns })
      room.apply('gm', { type: 'countdowns', countdowns })
      return moments
    }
    expect(send(1)).toHaveLength(1)
    expect(send(0)).toEqual([])
    expect(send(1)).toEqual([])
    expect(send(2)).toHaveLength(1)
  })

  it('nothing for Fear, or for a player', () => {
    const room = opened()
    expect(room.takeMoments('gm', { type: 'fear', fear: 3 })).toEqual([])
    expect(room.takeMoments('rae', { type: 'session' })).toEqual([])
  })
})

describe('posting moments', () => {
  const bound = () => {
    const sql = testSql()
    sql.sqlite
      .query(
        `insert into accounts (account_id, discord_id, created_at, updated_at) values ('gm', '1', 0, 0)`
      )
      .run()
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, created_at)
         values ('t1', 'gm', 'camp', 'inv', 0)`
      )
      .run()
    return sql
  }
  const bind = (sql: ReturnType<typeof testSql>, channel: string, at: number, kith?: string) =>
    sql.sqlite
      .query(
        `insert into discord_channels (channel_id, account_id, campaign_id, created_at, kith_table)
         values (?, 'gm', 'camp', ?, ?)`
      )
      .run(channel, at, kith ?? null)

  it('finds the campaign’s bound channels, the latest first, or none', async () => {
    const sql = bound()
    expect(await newsChannels(sql, 't1')).toEqual([])
    bind(sql, '111', 1)
    bind(sql, '222', 2)
    expect(await newsChannels(sql, 't1')).toEqual(['222', '111'])
  })

  it('rolls go to the channel the GM bound, news to Kith.town’s', async () => {
    const sql = bound()
    bind(sql, '333', 3, 't1')
    expect(await rollsChannel(sql, 't1'), 'none bound by hand').toBeNull()
    bind(sql, '111', 1)
    bind(sql, '444', 4)
    expect(await rollsChannel(sql, 't1')).toBe('444')
    expect(await newsChannels(sql, 't1')).toEqual(['333', '444', '111'])
  })

  it('sends a roll to the rolls channel, and nowhere without one', async () => {
    const sql = bound()
    const sent: unknown[] = []
    const bot: RelayBinding = {
      fetch: async (url, init) => {
        sent.push([url, JSON.parse(String(init?.body))])
        return Response.json({ ok: true, messageId: 'm1' })
      }
    }
    const roll = {
      who: 'Mira',
      label: 'Agility',
      result: '9 with Fear',
      detail: 'Hope 3 · Fear 6',
      tone: 'fear',
      fear: 1
    } as const
    bind(sql, '333', 3, 't1')
    await postRoll(sql, bot, 't1', { roll })
    expect(sent).toEqual([])
    bind(sql, '111', 1)
    await postRoll(sql, bot, 't1', { roll })
    expect(sent).toEqual([['https://relay/relay/post-roll', { channelId: '111', roll }]])
  })

  it('news goes to the GM’s channel where the bot is not let into Kith.town’s', async () => {
    const sql = bound()
    bind(sql, '333', 3, 't1')
    bind(sql, '111', 1)
    const tried: string[] = []
    const bot: RelayBinding = {
      fetch: async (_, init) => {
        const { channelId } = JSON.parse(String(init?.body))
        tried.push(channelId)
        return Response.json(
          channelId === '333'
            ? { ok: false, status: 403, message: 'no' }
            : { ok: true, messageId: 'm' }
        )
      }
    }
    await postMoments(sql, bot, 't1', ['A session started'])
    expect(tried).toEqual(['333', '111'])
  })

  it('a roll Discord had no room for is sent once more', async () => {
    const sql = bound()
    bind(sql, '111', 1)
    let sent = 0
    const bot: RelayBinding = {
      fetch: async () => {
        sent++
        return Response.json({ ok: false, status: 429, message: 'wait' })
      }
    }
    const roll = { who: 'M', label: 'A', result: '9', detail: '', tone: 'hope', fear: 0 } as const
    await postRoll(sql, bot, 't1', { roll }, 0)
    expect(sent).toBe(2)
  })

  it('sends the lines to the bot’s relay', async () => {
    const sql = bound()
    bind(sql, '111', 1)
    const sent: { url: string; body: unknown }[] = []
    const bot: RelayBinding = {
      fetch: async (url, init) => {
        sent.push({ url, body: JSON.parse(String(init?.body)) })
        return Response.json({ ok: true, messageId: 'm1' })
      }
    }
    await postMoments(sql, bot, 't1', ['A session started'])
    expect(sent).toEqual([
      {
        url: 'https://relay/relay/post-events',
        body: { channelId: '111', lines: ['A session started'] }
      }
    ])
  })

  it('says whose a post is in a channel two campaigns share', async () => {
    const sql = bound()
    bind(sql, '111', 1)
    sql.sqlite.exec(`
      update live_tables set name = 'Marlowe';
      insert into discord_channels (channel_id, account_id, campaign_id, created_at)
        values ('111', 'gm', 'second', 0);`)
    const sent: { game?: string }[] = []
    const bot: RelayBinding = {
      fetch: async (_, init) => {
        sent.push(JSON.parse(String(init?.body)))
        return Response.json({ ok: true, messageId: 'm1' })
      }
    }
    const roll = { who: 'M', label: 'A', result: '9', detail: '', tone: 'hope', fear: 0 } as const
    const post = async () => {
      sent.length = 0
      await postRoll(sql, bot, 't1', { roll })
      await postMoments(sql, bot, 't1', ['A session started'])
      return sent.map(({ game }) => game)
    }
    expect(await post()).toEqual(['Marlowe', 'Marlowe'])
    sql.sqlite.exec(`insert into campaigns (account_id, id, body, updated_at, deleted_at)
      values ('gm', 'second', '', 1, 1)`)
    expect(await post(), 'the other one deleted').toEqual([undefined, undefined])
  })

  it('on staging every new table counts as bound (staging.sql), each to an id of its own', async () => {
    const sql = testSql()
    const staging = readFileSync(join(import.meta.dir, '../../../staging.sql'), 'utf8')
    // Every deploy runs it again.
    sql.sqlite.exec(staging)
    sql.sqlite.exec(staging)
    sql.sqlite.exec(`
      insert into accounts (account_id, discord_id, created_at, updated_at) values ('gm', '1', 0, 0);
      insert into live_tables (id, owner_id, campaign_id, invite, created_at)
        values ('t1', 'gm', 'one', 'a', 0), ('t2', 'gm', 'two', 'b', 0);`)
    const [first] = await newsChannels(sql, 't1')
    const [second] = await newsChannels(sql, 't2')
    expect(first).toMatch(/^\d{17}$/)
    expect(second).toMatch(/^\d{17}$/)
    expect(second).not.toBe(first)
  })

  it('posts nothing with no channel bound', async () => {
    const sql = bound()
    let called = false
    const bot: RelayBinding = {
      fetch: async () => {
        called = true
        return Response.json({ ok: true, messageId: 'm1' })
      }
    }
    await postMoments(sql, bot, 't1', ['x'])
    expect(called).toBe(false)
  })
})
