import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { handleCharacters } from '../../../server/characters'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { tellSaved } from '../../../server/kithCharacter'
import { tableRooms } from '../../../server/table/rooms'

/** `/api/characters*`, answered by the Worker at request time (`src/server/characters.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request, locals }) => {
  const bindings = env as unknown as Env
  const sql = d1Sql(bindings.SHARED)
  const res = await handleCharacters(
    request,
    sql,
    r => identityOf(r, sql),
    Date.now(),
    bindings.PORTRAITS,
    (accountId, id) => locals.cfContext.waitUntil(tellSaved(sql, tableRooms, accountId, id))
  )
  return res ?? new Response('Not found', { status: 404 })
}
