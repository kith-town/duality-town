/** A page of a campaign's rolls, as its room keeps them (`./room.ts`). */

import type { RoomSql } from 'kithtown/kith/worker/rooms'
import { MAX_ROLLS, ROLLS_PAGE, type RollPage, type RollSaid } from '../../table/protocol'
import type { Person } from './api'

/**
 * Keeps a roll `by` somebody for the `seat` of a player: their own, or the one their GM rolls for
 * while they are out. False for one it has already, which is shown, and posted, once.
 */
export function keepRoll(
  sql: RoomSql,
  { id, roll, by, seat }: { id: string; roll: RollSaid; by: string; seat: string },
  now: number
): boolean {
  if (sql.exec('select 1 from rolls where id = ?', id).length > 0) return false
  sql.exec(
    'insert into rolls (id, body, at, account_id, seat) values (?, ?, ?, ?, ?)',
    id,
    JSON.stringify(roll),
    now,
    by,
    seat
  )
  sql.exec('delete from rolls where rowid <= (select max(rowid) from rolls) - ?', MAX_ROLLS)
  return true
}

/**
 * The rolls made before the one with the id `before`, or the newest, newest first. Each has the
 * name of the player it was for as it is now.
 */
export function rollPage(sql: RoomSql, gm: Person | undefined, before?: string): RollPage {
  const rows = sql.exec<{
    id: string
    body: string
    at: number
    seat: string | null
    by_gm: number
    name: string | null
  }>(
    `select r.id, r.body, r.at, r.seat, r.account_id is not r.seat as by_gm, s.name from rolls r
       left join seats s on s.account_id = r.seat
     ${before === undefined ? '' : 'where r.rowid < (select rowid from rolls where id = ?)'}
     order by r.rowid desc limit ?`,
    ...(before === undefined ? [] : [before]),
    ROLLS_PAGE + 1
  )
  const rolls = rows.slice(0, ROLLS_PAGE).map(({ id, body, at, seat, by_gm, name }) => ({
    ...(JSON.parse(body) as RollSaid),
    id,
    at,
    ...(seat === null
      ? {}
      : { player: name ?? (gm?.accountId === seat ? gm.name : 'A former player') }),
    ...(by_gm ? { byGm: true as const } : {})
  }))
  return { rolls, more: rows.length > ROLLS_PAGE }
}
