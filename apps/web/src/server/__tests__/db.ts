import type { Database } from 'bun:sqlite'
import { join } from 'node:path'
import { testDatabase, testRoomSql } from 'kithtown/worker/d1/testing'
import type { SavedSql } from '../db'
import type { RoomSql } from '../table/room'

/** The shared database for a test: `bun:sqlite` in memory, every migration applied in order. */
const MIGRATIONS = join(import.meta.dir, '../../../migrations')

export function testSql(): SavedSql & { sqlite: Database } {
  const db = testDatabase({ migrations: MIGRATIONS })
  return { run: db.run, first: db.first, all: db.all, sqlite: db.sqlite, d1: db }
}

/** A table room's own storage for a test. */
export const roomSql = (): RoomSql => testRoomSql()
