/**
 * The duality-town Worker, `wrangler.jsonc`'s `main`. Astro answers every
 * request through the Cloudflare adapter's handler, as before; this module adds
 * what a Worker exports beside its `fetch`, the live tables' rooms
 * (docs/adr/004-live-table.md), and serves a table's socket ahead of Astro, so
 * the room's `101` answer reaches the browser as the room made it. The
 * browser's error reports are answered here too (`server/errors.ts`).
 */
import { handle } from '@astrojs/cloudflare/handler'
import { identityOf } from './server/auth/index'
import { d1Sql } from './server/db'
import type { Env } from './server/env'
import { ERROR_REPORT_PATH, handleErrorReport } from './server/errors'
import { tableRooms } from './server/table/rooms'
import { socketTableId, tableSocket } from './server/tables'

export { TableRoom } from './server/table/durable'

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url)
    // The browser's error reports (src/lib/observability.ts), ahead of Astro.
    if (pathname === ERROR_REPORT_PATH)
      return handleErrorReport(request, { app: 'web', limiter: env.ERROR_REPORT_LIMIT })
    const id = socketTableId(pathname)
    if (id !== null) {
      const sql = d1Sql(env.SHARED)
      return tableSocket(request, id, sql, (r) => identityOf(r, sql), tableRooms)
    }
    return handle(request as never, env as never, ctx as never) as unknown as Promise<Response>
  },
}
