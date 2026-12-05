import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { handleCharacters } from '../../../server/characters'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'

/** `/api/characters*`, answered by the Worker at request time (`src/server/characters.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const sql = d1Sql((env as unknown as Env).SHARED)
  const res = await handleCharacters(request, sql, (r) => identityOf(r, sql))
  return res ?? new Response('Not found', { status: 404 })
}
