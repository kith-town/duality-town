import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { tableRooms } from '../../../server/table/rooms'
import { handleTables } from '../../../server/tables'

/** `/api/tables*`, the live tables' doors, answered by the Worker at request time (`src/server/tables.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request, locals }) => {
  const sql = d1Sql((env as unknown as Env).SHARED)
  const e = env as unknown as Env
  const res = await handleTables(
    request,
    sql,
    r => identityOf(r, sql),
    tableRooms,
    Date.now(),
    e.KITH,
    work => locals.cfContext.waitUntil(work),
    e.BOT
  )
  return res ?? new Response('Not found', { status: 404 })
}
