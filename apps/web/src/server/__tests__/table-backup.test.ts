import { describe, expect, it } from 'bun:test'
import type { RoomDump } from 'kithtown/worker/rooms'
import { backUpTables } from '../table/backup'
import { testSql } from './db'

const NOW = Date.parse('2026-12-15T07:00:00Z')
const fear = (n: number): RoomDump => ({ format: 1, schema: 1, tables: { fear: [{ n }] } })

function tables(ids: string[]) {
  const sql = testSql()
  sql.sqlite.exec(
    `insert into accounts (account_id, discord_id, created_at, updated_at) values ('acct-rae', '1', 0, 0)`,
  )
  for (const [i, id] of ids.entries())
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
         values (?, 'acct-rae', ?, ?, '', '', 0)`,
      )
      .run(id, `camp${i}`, `invite-secret-0000${i}`)
  return sql
}

describe('backUpTables', () => {
  it('writes every live table room that holds anything, under the day', async () => {
    const files = new Map<string, string>()
    const archive = {
      async put(key: string, value: string) {
        files.set(key, value)
      },
    }
    const manifest = await backUpTables(
      tables(['t-one', 't-two']),
      archive,
      async (id) => (id === 't-two' ? { format: 1, schema: 1, tables: { fear: [] } } : fear(3)),
      NOW,
    )
    expect(manifest).toMatchObject({ written: 1, empty: 1, failed: [] })
    expect(JSON.parse(files.get('rooms/2026-12-15/table/t-one.json') ?? '{}')).toEqual(fear(3))
    expect(files.has('rooms/2026-12-15/manifest.json')).toBe(true)
  })
})
