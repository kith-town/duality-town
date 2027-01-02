/** A page of a campaign's rolls, as its room keeps them (`./room.ts`). */

import type { RoomSql } from 'kithtown/kith/worker/rooms'
import { ROLLS_PAGE, type RollPage, type RollSaid } from '../../table/protocol'
import type { Person } from './api'

/**
 * The rolls made before the one with the id `before`, or the newest, newest first. Each has the
 * name of whoever rolled as it is now.
 */
export function rollPage(sql: RoomSql, gm: Person | undefined, before?: string): RollPage {
  const rows = sql.exec<{
    id: string
    body: string
    at: number
    account_id: string | null
    name: string | null
  }>(
    `select r.id, r.body, r.at, r.account_id, s.name from rolls r
       left join seats s on s.account_id = r.account_id
     ${before === undefined ? '' : 'where r.rowid < (select rowid from rolls where id = ?)'}
     order by r.rowid desc limit ?`,
    ...(before === undefined ? [] : [before]),
    ROLLS_PAGE + 1
  )
  const rolls = rows.slice(0, ROLLS_PAGE).map(({ id, body, at, account_id: by, name }) => ({
    ...(JSON.parse(body) as RollSaid),
    id,
    at,
    ...(by === null ? {} : { player: name ?? (gm?.accountId === by ? gm.name : 'A former player') })
  }))
  return { rolls, more: rows.length > ROLLS_PAGE }
}
