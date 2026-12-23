import { describe, expect, it, spyOn } from 'bun:test'
import { missingOnKith, sayMissing } from '../kithDay'
import { testSql } from './db'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-23T07:00:00Z')

type Row = { name?: string; at?: number; kith?: string; asked?: string; pending?: string }

function world() {
  const sql = testSql()
  sql.sqlite.exec(
    `insert into accounts (account_id, discord_id, created_at, updated_at) values ('gm', '1', 0, 0), ('old', '2', 0, 0);
     insert into kith_linked (account_id, linked_at) values ('gm', 1)`
  )
  const table = (
    id: string,
    { name = 'A', at = NOW - DAY, kith, asked, pending }: Row = {},
    owner = 'gm'
  ) =>
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, created_at, kith_campaign_id, kith_asked_id, name_pending)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, owner, `c-${id}`, `i-${id}`, name, at, kith ?? null, asked ?? null, pending ?? null)
  return { sql, table }
}

describe('campaigns missing on Kith.town, once a night', () => {
  it('counts only one that should be there', async () => {
    const { sql, table } = world()
    table('lost')
    table('named-since', { name: '', pending: 'B' })
    table('linked', { kith: 'k-1' })
    table('asked', { asked: 'k-2' })
    table('off')
    table('deleted')
    table('unnamed', { name: ' ' })
    table('made-now', { at: NOW - 60_000 })
    table('long-ago', { at: NOW - 8 * DAY })
    table('never-links', {}, 'old')
    sql.sqlite.exec(
      `insert into kith_off (account_id, campaign_id, off_at) values ('gm', 'c-off', 1);
       insert into campaigns (account_id, id, body, updated_at, deleted_at) values ('gm', 'c-deleted', '', 1, 1)`
    )
    expect(await missingOnKith(sql, NOW)).toBe(2)
  })

  it('is an error only when one is', async () => {
    const error = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { sql, table } = world()
      await sayMissing(sql, NOW)
      expect(error).not.toHaveBeenCalled()
      table('lost')
      await sayMissing(sql, NOW)
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })
})
