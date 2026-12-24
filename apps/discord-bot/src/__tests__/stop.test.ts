import { describe, expect, test } from 'bun:test'
import { handle } from '../commands'
import type { BotStore, StopAnswer, StopUp } from '../store'
import { button, customIds, slash, textOf, USER } from './helpers'

const UP: StopUp = {
  id: 'table-1',
  name: 'The *Vale*',
  at: 1_766_496_000_000,
  posted: true,
  unconfirmed: false,
  trying: false,
  sending: false,
  runs: false
}
const ME = { accountId: 'acc', discordId: USER.id, name: 'Ana' }

/** A site that answers a press as told, and keeps what it was asked. */
function site(answer: StopAnswer | Promise<StopAnswer>, over: Partial<BotStore> = {}) {
  const asked: unknown[][] = []
  const store = {
    account: async () => ({ accountId: 'acc', name: 'Ana' }),
    stopTables: async () => [
      { id: 'table-1', name: 'The Vale' },
      { id: 'table-2', name: 'Sablewood' }
    ],
    pressStop: async (...args: unknown[]) => {
      asked.push(args)
      return answer
    },
    liftStop: async (...args: unknown[]) => {
      asked.push(args)
      return true
    },
    ...over
  } as unknown as BotStore
  return { store, asked }
}

const isPrivate = (res: unknown) => ((res as { data: { flags: number } }).data.flags & 64) !== 0

describe('/duality x-card', () => {
  test('goes up at once, says so to the presser alone, and offers to resume', async () => {
    const { store, asked } = site({ up: UP })
    const i = Object.assign(slash('x-card'), { channel: { id: '9', type: 11, parent_id: '8' } })
    const res = await handle(i, { store })
    expect(isPrivate(res)).toBe(true)
    expect(asked).toEqual([
      [ME, { table: null, channelIds: ['9', '8'], within: expect.any(Number) }]
    ])
    expect(textOf(res)).toContain('The X-Card is up for The \\*Vale\\*')
    expect(textOf(res)).toContain('Only your GM is told it was you')
    expect(textOf(res)).toContain('Its Discord channel has the alert.')
    const [resume = ''] = customIds(res)
    const down = await handle(button(resume), { store })
    expect(asked[1]).toEqual([ME, 'table-1', UP.at])
    expect(isPrivate(down)).toBe(true)
    expect(textOf(down)).toContain('Play on when you’re ready')
  })

  test('promises no alert that Discord hasn’t taken', async () => {
    const told = async (up: Partial<StopUp>) =>
      textOf(await handle(slash('x-card'), site({ up: { ...UP, posted: false, ...up } })))
    for (const up of [{}, { unconfirmed: true }, { trying: true }, { sending: true }]) {
      expect(await told(up)).toContain('Please tell the table yourself')
      expect(await told(up)).not.toContain('has the alert')
    }
    const unseen = await handle(slash('x-card'), site({ up: { ...UP, at: null } }))
    expect(textOf(unseen)).toContain('couldn’t show it')
    expect(customIds(unseen)).toEqual([])
    // On no screen and not in Discord: it never says that the game is paused.
    expect(await told({ at: null, trying: true })).toContain('may not be up')
    expect(await told({ at: null, trying: true })).not.toContain('The game is paused')
    expect(await told({ runs: true })).not.toContain('your GM')
  })

  test('asks which campaign, and presses the one picked', async () => {
    const { store, asked } = site({
      pick: Array.from({ length: 7 }, (_, n) => ({ id: `t${n}`, name: `Campaign ${n}` }))
    })
    const res = await handle(slash('x-card'), { store })
    expect(textOf(res)).toContain('isn’t up yet')
    const ids = customIds(res)
    expect(ids).toHaveLength(7)
    await handle(button(ids[1] ?? ''), { store })
    expect(asked[1]).toEqual([ME, { table: 't1', channelIds: [], within: expect.any(Number) }])
  })

  test('autocompletes every campaign they are in', async () => {
    const res = await handle(
      slash('x-card', [{ name: 'campaign', type: 3, value: 'sab', focused: true }], 4),
      site({ no: 'none' })
    )
    expect(res).toMatchObject({ data: { choices: [{ name: 'Sablewood', value: 'table-2' }] } })
  })

  test('always says when it isn’t up, and what to do instead', async () => {
    for (const no of ['none', 'not-yours', 'failed'] as const) {
      const res = await handle(slash('x-card'), site({ no }))
      expect(isPrivate(res)).toBe(true)
      expect(textOf(res)).toContain('Please tell the table yourself')
    }
    const stranger = await handle(slash('x-card'), site({ up: UP }, { account: async () => null }))
    expect(textOf(stranger)).toContain('/x-card')
    const away = site({ up: UP }, { account: () => Promise.reject(new Error('away')) })
    expect(textOf(await handle(slash('x-card'), away))).toContain('may not be up')
    expect(textOf(await handle(slash('x-card'), { store: null }))).toContain('may not be up')
  })

  test('answers before Discord gives up, and lets the press finish', async () => {
    const kept: Promise<unknown>[] = []
    const late = site(new Promise<StopAnswer>(done => setTimeout(done, 2600, { up: UP })))
    const res = await handle(slash('x-card'), {
      store: late.store,
      waitUntil: work => kept.push(work)
    })
    expect(textOf(res)).toContain('may not be up')
    expect(kept).toHaveLength(1)
    await kept[0]
  })

  test('someone else’s sign is theirs or the GM’s to take down', async () => {
    const { store } = site({ up: UP }, { liftStop: async () => false })
    const res = await handle(button(`xlift:table-1:${UP.at}`), { store })
    expect(textOf(res)).toContain('Your GM takes it down')
    const away = site({ up: UP }, { liftStop: () => Promise.reject(new Error('away')) })
    const unsure = await handle(button(`xlift:table-1:${UP.at}`), away)
    expect(textOf(unsure)).toContain('may still be up')
  })
})
