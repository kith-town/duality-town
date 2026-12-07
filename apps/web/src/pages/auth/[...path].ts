import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { handleAuth } from '../../server/auth/index'
import { d1Sql } from '../../server/db'
import type { Env } from '../../server/env'

/** `/auth/*`, answered by the Worker at request time (`src/server/auth/`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const e = env as unknown as Env
  const res = await handleAuth(request, {
    sql: d1Sql(e.SHARED),
    discord:
      e.DISCORD_CLIENT_ID && e.DISCORD_CLIENT_SECRET
        ? { clientId: e.DISCORD_CLIENT_ID, clientSecret: e.DISCORD_CLIENT_SECRET }
        : undefined,
    portraits: e.PORTRAITS,
  })
  return res ?? new Response('Not found', { status: 404 })
}
