import { expect, it } from 'bun:test'
import { OWNED } from '../auth/owned'
import { testSql } from './db'

/**
 * Empty in production, and nothing writes them: they wait to be dropped. Only Kith.town's older seat
 * calls (`kithSite.ts`) still look in `seat_leaves`.
 */
const UNUSED = ['character_shares', 'kith_hidden', 'kith_off', 'seat_leaves']
/** The sign-in's own, which the kit deletes. */
const SIGN_IN = ['accounts', 'sessions']

it('every table that holds an account’s rows is on the list that exports and deletes them', () => {
  const { sqlite } = testSql()
  const held = sqlite
    .query<{ name: string }, []>(
      `select distinct m.name from sqlite_master m, pragma_table_info(m.name) c
       where m.type = 'table' and c.name in ('account_id', 'owner_id', 'table_id')`
    )
    .all()
    .map(row => row.name)
    .filter(name => ![...UNUSED, ...SIGN_IN].includes(name))
  expect(OWNED.map(one => one.table).sort()).toEqual(held.sort())
})
