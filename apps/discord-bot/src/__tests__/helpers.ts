import { Database } from 'bun:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { APIInteraction } from 'discord-api-types/v10'
import type { Sql } from '../account'

/** The site's database on `bun:sqlite`, every apps/web migration applied. */
const MIGRATIONS = join(import.meta.dir, '../../../web/migrations')

export function testSql(): Sql & { sqlite: Database } {
  const sqlite = new Database(':memory:')
  for (const f of readdirSync(MIGRATIONS)
    .filter((x) => x.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  return {
    sqlite,
    async first<Row>(q: string, ...b: (string | number | null)[]) {
      return (sqlite.query(q).get(...b) as Row | null) ?? null
    },
    async all<Row>(q: string, ...b: (string | number | null)[]) {
      return sqlite.query(q).all(...b) as Row[]
    },
    async run(q: string, ...b: (string | number | null)[]) {
      return sqlite.query(q).run(...b).changes
    },
  }
}

export const USER = { id: '123456789012345678', username: 'ana', global_name: 'Ana' }

/** A slash command interaction for `/duality <sub>` with options. */
export function slash(
  sub: string,
  options: { name: string; type: number; value: unknown; focused?: boolean }[] = [],
  type = 2,
) {
  return {
    id: '1',
    application_id: 'app',
    type,
    token: 't',
    version: 1,
    user: USER,
    data: { id: 'c', name: 'duality', type: 1, options: [{ type: 1, name: sub, options }] },
  } as unknown as APIInteraction
}

export function button(customId: string, user = USER) {
  return {
    id: '2',
    application_id: 'app',
    type: 3,
    token: 't',
    version: 1,
    user,
    data: { custom_id: customId, component_type: 2 },
  } as unknown as APIInteraction
}

/** Every text in a reply's container, joined. */
export function textOf(res: unknown): string {
  const out: string[] = []
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk)
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      if (typeof o.content === 'string') out.push(o.content)
      Object.values(o).forEach(walk)
    }
  }
  walk(res)
  return out.join('\n')
}

/** Every button custom id in a reply. */
export function customIds(res: unknown): string[] {
  const out: string[] = []
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk)
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      if (typeof o.custom_id === 'string') out.push(o.custom_id)
      Object.values(o).forEach(walk)
    }
  }
  walk(res)
  return out
}
