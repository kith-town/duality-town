import { Database } from 'bun:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Sql, SqlValue } from '../db'

/** The shared database for a test: `bun:sqlite` in memory, every migration applied in order. */
const MIGRATIONS = join(import.meta.dir, '../../../migrations')

export function testSql(): Sql & { sqlite: Database } {
  const sqlite = new Database(':memory:')
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  return {
    sqlite,
    async run(query, ...bindings) {
      sqlite.query(query).run(...bindings)
    },
    async first<Row>(query: string, ...bindings: SqlValue[]) {
      return (sqlite.query(query).get(...bindings) as Row | null) ?? null
    },
    async all<Row>(query: string, ...bindings: SqlValue[]) {
      return sqlite.query(query).all(...bindings) as Row[]
    },
  }
}
