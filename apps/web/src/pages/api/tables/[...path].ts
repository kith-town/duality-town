import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { handleGmSheet } from '../../../server/gmSheets'
import { tableRooms } from '../../../server/table/rooms'
import { handleTables } from '../../../server/tables'

/** `/api/tables*`, the live tables' doors, answered by the Worker at request time (`src/server/tables.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request, locals }) => {
  const sql = d1Sql((env as unknown as Env).SHARED)
  const e = env as unknown as Env
  const who = (r: Request) => identityOf(r, sql)
  const res =
    (await handleGmSheet(request, sql, who, tableRooms, Date.now(), e.KITH)) ??
    (await handleTables(
      request,
      sql,
      who,
      tableRooms,
      Date.now(),
      e.KITH,
      work => locals.cfContext.waitUntil(work),
      e.BOT
    ))
  return res ?? new Response('Not found', { status: 404 })
}
