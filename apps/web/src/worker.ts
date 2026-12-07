/**
 * The duality-town Worker, `wrangler.jsonc`'s `main`. Astro answers every
 * request through the Cloudflare adapter's handler, as before; this module adds
 * what a Worker exports beside its `fetch`, the live tables' rooms
 * (docs/adr/004-live-table.md), and serves a table's socket ahead of Astro, so
 * the room's `101` answer reaches the browser as the room made it.
 */
import { handle } from '@astrojs/cloudflare/handler'
import { identityOf } from './server/auth/index'
import { d1Sql } from './server/db'
import type { Env } from './server/env'
import { tableRooms } from './server/table/rooms'
import { socketTableId, tableSocket } from './server/tables'

export { TableRoom } from './server/table/durable'

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const id = socketTableId(new URL(request.url).pathname)
    if (id !== null) {
      const sql = d1Sql(env.SHARED)
      return tableSocket(request, id, sql, (r) => identityOf(r, sql), tableRooms)
    }
    return handle(request as never, env as never, ctx as never) as unknown as Promise<Response>
  },
}
