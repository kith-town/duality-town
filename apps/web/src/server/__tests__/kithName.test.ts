import { describe, expect, it } from 'bun:test'
import { renamed } from '../kithName'
import { world } from './kithed'

/** Kith.town's word of a rename, for a campaign linked before this site kept copies (`src/server/kithName.ts`). */

async function linkedBefore() {
  const w = world()
  await w.save('Marlowe')
  await w.open()
  await w.sql.run('delete from kith_copies')
  const kithSays = (name: string, now?: number) =>
    renamed(w.sql, w.rooms, { kithCampaignId: 'c1', name }, now)
  return { ...w, kithSays }
}
const named = (name: string) => ({ name, saved: name, room: { name } })

describe('a campaign renamed on Kith.town, with no copy here yet', () => {
  it('is renamed for its GM and players', async () => {
    const { sql, here, kithSays } = await linkedBefore()
    const saved = () =>
      sql.first<{ at: number; body: string }>('select updated_at as at, body from campaigns')
    const before = await saved()
    expect(await kithSays('Iron Coast', 1)).toEqual({ ok: true })
    expect(await here()).toMatchObject(named('Iron Coast'))
    // Newer than every device's copy, and both of its dates agree.
    const now = await saved()
    expect(now?.at).toBeGreaterThan(before?.at ?? 0)
    expect(JSON.parse(now?.body ?? '').updatedAt).toBe(now?.at)
  })

  it('cut off half way, it is told again and all of it changes', async () => {
    const { at, here, kithSays } = await linkedBefore()
    at.rooms = false
    await expect(kithSays('Iron')).rejects.toThrow('room down')
    at.rooms = true
    await kithSays('Iron Coast')
    expect(await here()).toMatchObject(named('Iron Coast'))
  })

  it('told while an older ask was still out, it is told again after', async () => {
    const { sql, here, kithSays } = await linkedBefore()
    await sql.run("update live_tables set name_pending = 'Iron', name_asked_at = 1000")
    await expect(kithSays('Dusk', 2000)).rejects.toThrow('just now')
    expect(await here()).toMatchObject(named('Marlowe'))
  })

  it('brings the GM’s copy in line where the two differed from before', async () => {
    const { sql, here, kithSays } = await linkedBefore()
    await sql.run("update campaigns set body = json_set(body, '$.name', 'Iron')")
    await kithSays('Marlowe')
    expect(await here()).toMatchObject(named('Marlowe'))
  })

  it('refuses what is no name', async () => {
    const { kithSays } = await linkedBefore()
    await expect(kithSays(' ')).rejects.toThrow('not a campaign')
  })
})
