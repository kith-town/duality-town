import { Database } from 'bun:sqlite'
import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The channels' table made again for sharing (`migrations/0029_shared_channels.sql`). */

const WEB = join(import.meta.dir, '../../..')
const OURS = '0029_shared_channels.sql'
const sqlOf = (file: string) => readFileSync(join(WEB, file), 'utf8')

/** A database as it was before that migration, with campaigns bound in it. */
function before() {
  const sqlite = new Database(':memory:')
  sqlite.exec('pragma foreign_keys = on')
  for (const file of readdirSync(join(WEB, 'migrations')).sort())
    if (file.endsWith('.sql') && file < OURS) sqlite.exec(sqlOf(`migrations/${file}`))
  sqlite.exec(`
    insert into accounts (account_id, discord_id, created_at, updated_at)
      values ('gm', '1', 0, 0), ('rae', '2', 0, 0);
    insert into live_tables (id, owner_id, campaign_id, invite, created_at)
      values ('t1', 'gm', 'one', 'a', 0);
    insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
      values ('11', '7', 'gm', 'one', 5, 't1'), ('22', null, 'rae', 'two', 6, null);`)
  return {
    sqlite,
    rows: () =>
      sqlite.query('select * from discord_channels order by channel_id, account_id').all(),
    migrate: () => sqlite.transaction(() => sqlite.exec(sqlOf(`migrations/${OURS}`)))()
  }
}

describe('the migration to shared channels', () => {
  it('keeps every row as it was, and lets a second campaign in', () => {
    const { sqlite, rows, migrate } = before()
    const were = rows()
    expect(were).toHaveLength(2)
    migrate()
    expect(rows()).toEqual(were)
    sqlite.exec(`insert into discord_channels (channel_id, account_id, campaign_id, created_at)
      values ('11', 'rae', 'two', 7)`)
    expect(rows()).toHaveLength(3)
  })

  it('hands a table’s channels on with it, as before', () => {
    const { sqlite, rows, migrate } = before()
    migrate()
    sqlite.exec("update live_tables set owner_id = 'rae' where id = 't1'")
    expect(rows()).toMatchObject([
      { channel_id: '11', account_id: 'rae', campaign_id: 'one' },
      { channel_id: '22', account_id: 'rae', campaign_id: 'two' }
    ])
  })

  it('runs on staging, whose own trigger names the table and comes back after it', () => {
    const { sqlite, rows, migrate } = before()
    sqlite.exec(sqlOf('staging.sql'))
    migrate()
    sqlite.exec(sqlOf('staging.sql'))
    sqlite.exec(`insert into live_tables (id, owner_id, campaign_id, invite, created_at)
      values ('t2', 'gm', 'three', 'b', 0)`)
    expect(rows()).toHaveLength(3)
  })
})
