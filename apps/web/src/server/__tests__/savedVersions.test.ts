import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { forgetSavedRows } from '../auth/store'
import { testSql } from './db'

/** The overwritten versions the triggers keep (`migrations/0016_saved_versions.sql`). */

const LONG = 'x'.repeat(300)

function table(name: 'characters' | 'campaigns') {
  const sql = testSql()
  for (const who of ['rae', 'kit'])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(who, who)
  let at = 0
  const save = (body: string, who = 'rae', id = 'abc12345') =>
    sql.run(
      `insert into ${name} (account_id, id, body, updated_at, deleted_at) values (?, ?, ?, ?, null)
       on conflict (account_id, id) do update set body = excluded.body, updated_at = excluded.updated_at`,
      who,
      id,
      body,
      ++at
    )
  const kept = async (who = 'rae', id = 'abc12345') =>
    (
      await sql.all<{ body: string }>(
        'select body from saved_versions where account_id = ? and item_id = ? order by seq',
        who,
        id
      )
    ).map(v => v.body)
  /** As if the versions kept so far had been kept this long ago. */
  const wait = (minutes: number) =>
    sql.run('update saved_versions set kept_at = kept_at - ?', minutes * 60_000)
  return { sql, save, kept, wait }
}

describe.each(['characters', 'campaigns'] as const)('overwritten %s', name => {
  it('are kept with when they were saved and overwritten', async () => {
    const t = table(name)
    await t.save('one')
    expect(await t.kept()).toEqual([])
    await t.save('two')
    const [row] = await t.sql.all<Record<string, unknown>>('select * from saved_versions')
    expect(row).toMatchObject({
      account_id: 'rae',
      kind: name.slice(0, -1),
      item_id: 'abc12345',
      body: 'one',
      updated_at: 1
    })
    expect(Math.abs(Number(row?.kept_at) - Date.now())).toBeLessThan(5000)
  })

  it('are kept once in ten minutes, however many edits a moment holds', async () => {
    const t = table(name)
    for (const body of ['one', 'two', 'three', 'four']) await t.save(body)
    expect(await t.kept()).toEqual(['one'])
    await t.wait(11)
    await t.save('five')
    expect(await t.kept()).toEqual(['one', 'four'])
  })

  it('are kept within the ten minutes, once a minute, when a save made one much shorter', async () => {
    const t = table(name)
    await t.save('one')
    await t.save(`two${LONG}${LONG}`)
    await t.wait(2)
    await t.save(`three${LONG}`)
    await t.save('four')
    expect(await t.kept()).toEqual(['one', `two${LONG}${LONG}`])
  })

  it('stay under five million characters for an account, the oldest going first', async () => {
    const t = table(name)
    const big = 'x'.repeat(2_000_000)
    for (const n of [1, 2, 3, 4]) {
      await t.save(`${n}${big}`)
      await t.wait(11)
    }
    expect((await t.kept()).map(body => body[0])).toEqual(['2', '3'])
  })

  it('are the last ten, each item and account on its own', async () => {
    const t = table(name)
    await t.save('theirs', 'kit')
    await t.save('theirs too', 'kit')
    await t.save('other', 'rae', 'other123')
    await t.save('other too', 'rae', 'other123')
    for (let n = 1; n <= 13; n++) {
      await t.save(`v${n}`)
      await t.wait(11)
    }
    expect(await t.kept()).toEqual(['v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12'])
    expect(await t.kept('kit')).toEqual(['theirs'])
    expect(await t.kept('rae', 'other123')).toEqual(['other'])
  })

  it('are not kept for a save that changed nothing', async () => {
    const t = table(name)
    await t.save('one')
    await t.save('one')
    expect(await t.kept()).toEqual([])
  })

  it('go when the item is deleted, and only its own', async () => {
    const t = table(name)
    for (const id of ['abc12345', 'other123']) {
      await t.save('one', 'rae', id)
      await t.save('two', 'rae', id)
    }
    await t.sql.run(
      `update ${name} set body = '', updated_at = 9, deleted_at = 9 where id = ?`,
      'abc12345'
    )
    expect(await t.kept()).toEqual([])
    expect(await t.kept('rae', 'other123')).toEqual(['one'])
  })

  it('go with the account', async () => {
    const t = table(name)
    for (const who of ['rae', 'kit']) {
      await t.save('one', who)
      await t.save('two', who)
    }
    await forgetSavedRows(t.sql, 'rae')
    expect(await t.kept()).toEqual([])
    expect(await t.kept('kit')).toEqual(['one'])
  })
})

describe('putting a version back, as docs/ops/undo.md says', () => {
  const doc = readFileSync(join(import.meta.dir, '../../../../../docs/ops/undo.md'), 'utf8')
  const restore = (seq: number) =>
    (/--command "(update characters as c .*)"/.exec(doc)?.[1] ?? '')
      .replace('<seq>', String(seq))
      .replace('<account>', 'rae')
      .replace('<id>', 'abc12345')

  it('keeps the privacy and artwork of today, and is newer than what it replaces', async () => {
    const t = table('characters')
    const ahead = Date.now() + 3_600_000
    await t.save(
      JSON.stringify({
        notes: 'kept',
        portrait: { kind: 'upload', key: 'a' },
        campaign: { table: 'left' },
        updatedAt: 1
      })
    )
    await t.save(
      JSON.stringify({
        notes: '',
        portrait: { kind: 'class' },
        private: true,
        campaign: { table: 'now' },
        updatedAt: ahead
      })
    )
    await t.sql.run('update characters set updated_at = ?', ahead)
    await t.sql.run(restore(1))
    const row = await t.sql.first<{ body: string; updated_at: number }>('select * from characters')
    expect(row?.updated_at).toBe(ahead + 1)
    expect(JSON.parse(row?.body ?? '')).toEqual({
      notes: 'kept',
      portrait: { kind: 'class' },
      private: true,
      campaign: { table: 'now' },
      updatedAt: ahead + 1
    })
  })

  it('refuses a version of somebody else’s', async () => {
    const t = table('characters')
    await t.save('{}')
    await t.save('{"theirs":1}', 'kit')
    await t.save('{"theirs":2}', 'kit')
    await expect(t.sql.run(restore(1))).rejects.toThrow('NOT NULL')
  })
})
