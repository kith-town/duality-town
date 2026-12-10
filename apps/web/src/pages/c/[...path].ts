import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { characterPage } from '../../server/characterPage'
import { d1Sql } from '../../server/db'
import type { Env } from '../../server/env'

/** `/c/<token>/`, a character's sheet with the character in its link preview (`src/server/characterPage.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const res = await characterPage(request, d1Sql((env as unknown as Env).SHARED))
  return res ?? new Response('Not found', { status: 404 })
}
