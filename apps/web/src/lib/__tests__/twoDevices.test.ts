import { afterEach, beforeEach, expect, it } from 'bun:test'
import { merge3 } from 'kithtown/saving'
import { testSql } from '../../server/__tests__/db'
import { handleCampaigns } from '../../server/campaigns'
import { SAVED_ON } from '../../server/savedItems'

/** Two pages from before the kit's saving, saving one campaign to the real save route, each from the copy it last read. */
const ORIGIN = 'https://duality.town'
type Item = { id: string; version: 1; updatedAt: number; notes: string; fear: number }
const first: Item = { id: 'camp-1', version: 1, updatedAt: 10, notes: '', fear: 0 }

let sql: ReturnType<typeof testSql>
const put = async (body: Item, on?: number) => {
  const res = await handleCampaigns(
    new Request(`${ORIGIN}/api/campaigns/${body.id}/`, {
      method: 'PUT',
      headers: { origin: ORIGIN, ...(on === undefined ? {} : { [SAVED_ON]: String(on) }) },
      body: JSON.stringify(body)
    }),
    sql,
    async () => ({ accountId: 'gm', discordId: '1', name: 'GM', avatarUrl: null, admin: false }),
    () => {
      throw new Error('a save opens no table')
    }
  )
  if (!res) throw new Error('no answer')
  return { status: res.status, item: (await res.json()) as Item }
}

beforeEach(async () => {
  sql = testSql()
  sql.sqlite.run(
    "insert into accounts (account_id, discord_id, created_at, updated_at) values ('gm', '1', 0, 0)"
  )
  await put(first)
})
afterEach(() => sql.sqlite.close())

it('refuses a save from an old copy, however new its stamp, and answers the newer one', async () => {
  const laptop = await put({ ...first, notes: 'an evening of notes', updatedAt: 20 }, 10)
  expect(laptop.status).toBe(200)
  const phone = { ...first, fear: 2, updatedAt: 99 }
  const refused = await put(phone, 10)
  expect(refused.status).toBe(412)
  expect(refused.item.notes).toBe('an evening of notes')
  const merged = { ...merge3(first, phone, refused.item), updatedAt: 100 }
  expect((await put(merged, refused.item.updatedAt)).item).toMatchObject({
    notes: 'an evening of notes',
    fear: 2
  })
})

it('stamps a save later than the one it replaces, whatever the device’s clock says', async () => {
  const slow = await put({ ...first, fear: 1, updatedAt: 3 }, 10)
  expect(slow.item.updatedAt).toBe(11)
  expect((await put({ ...slow.item, fear: 2, updatedAt: 4 }, 11)).item.updatedAt).toBe(12)
})

it('still takes the newest stamp from a page that names no copy', async () => {
  expect((await put({ ...first, fear: 5, updatedAt: 30 })).item.fear).toBe(5)
  expect((await put({ ...first, fear: 1, updatedAt: 20 })).item.fear).toBe(5)
})

it('answers 410 for one deleted meanwhile', async () => {
  sql.sqlite.run("update campaigns set deleted_at = 1, body = ''")
  expect((await put({ ...first, updatedAt: 40 }, 10)).status).toBe(410)
})

it('reads a broken header as naming no copy', async () => {
  const broken = await put({ ...first, fear: 5, updatedAt: 30 }, Number.NaN)
  expect(broken).toMatchObject({ status: 200, item: { fear: 5 } })
})
