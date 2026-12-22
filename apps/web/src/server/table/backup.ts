/**
 * The nightly backup of every live table's room: each room's storage as one
 * JSON dump in the private R2 bucket `dh-archive`, under
 * `rooms/<day>/table/<id>.json`, with a manifest beside them
 * (`archiveRooms`, `kithtown/kith/worker/rooms`, as salvageunion.io backs up its
 * rooms). Durable Objects keep 30 days of their own recovery; these outlast
 * it. A table's room holds what the shared database doesn't: its Fear,
 * countdowns and the characters brought.
 *
 * Which tables exist is the shared database's to say (`live_tables`).
 */
import {
  type ArchiveBucket,
  type ArchiveManifest,
  archiveRooms,
  type RoomDump
} from 'kithtown/kith/worker/rooms'
import type { Sql } from '../db'

/** How the backup reaches a table's room (`./rooms.ts`). */
export type DumpTable = (id: string) => Promise<RoomDump>

export async function backUpTables(
  sql: Sql,
  archive: ArchiveBucket,
  dump: DumpTable,
  now: number
): Promise<ArchiveManifest> {
  const rows = await sql.all<{ id: string }>('select id from live_tables order by id')
  return archiveRooms({
    archive,
    now,
    rooms: rows.map(row => ({ kind: 'table', name: row.id })),
    dump: room => dump(room.name)
  })
}
