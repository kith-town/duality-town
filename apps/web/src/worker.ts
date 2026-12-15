/**
 * The duality-town Worker, `wrangler.jsonc`'s `main`. Astro answers every
 * request through the Cloudflare adapter's handler, as before; this module adds
 * what a Worker exports beside its `fetch`, the live tables' rooms
 * (docs/adr/004-live-table.md), and serves a table's socket ahead of Astro, so
 * the room's `101` answer reaches the browser as the room made it. The
 * browser's error reports are answered here too (`kithtown/worker/errors`), and every address inside
 * the two apps gets its app's page with its own preview (`server/appPage.ts`). Its Cron
 * Trigger backs up every table's room to R2 each night (`server/table/backup.ts`)
 * and files waiting feedback as GitHub issues each hour (`server/feedback.ts`).
 * `KithSite` is Kith's door in: a table made on Kith, made here too (`server/kithSite.ts`).
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import { handle } from '@astrojs/cloudflare/handler'
import { ERROR_REPORT_PATH, handleErrorReport } from 'kithtown/worker/errors'
import { appPage } from './server/appPage'
import { identityOf } from './server/auth/index'
import { d1Sql } from './server/db'
import type { Env } from './server/env'
import { FEEDBACK_CRON, sweepFeedback } from './server/feedback'
import { type Provisioned, type ProvisionInput, provision } from './server/kithSite'
import { backUpTables } from './server/table/backup'
import { dumpTable, tableRooms } from './server/table/rooms'
import { socketTableId, tableSocket } from './server/tables'

export { TableRoom } from './server/table/durable'

/**
 * Kith's door in, by service binding (Kith's `wrangler.jsonc` names this
 * entrypoint). Only a Worker on this Cloudflare account can bind it; that is
 * the access control. The `caller` prop is a label, so a binding made for
 * something else (a preview, a test) is refused rather than trusted.
 */
export class KithSite extends WorkerEntrypoint<Env, { caller?: string }> {
  /** Make the GM's account, campaign and linked table here for a Kith table, or find them. */
  provision(input: ProvisionInput): Promise<Provisioned> {
    // Kith's binding names itself (`props`); a binding that does not is refused.
    if (this.ctx.props.caller !== 'kith') throw new Error('Not Kith')
    return provision(d1Sql(this.env.SHARED), tableRooms, input)
  }
}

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
    // Every address inside the Builder and Campaigns is that app's page, with its own preview.
    if (/^\/(build|campaigns)\/./.test(pathname) && !pathname.includes('.')) {
      const sql = d1Sql(env.SHARED)
      return appPage(
        request,
        sql,
        (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        { who: async (r) => (await identityOf(r, sql))?.accountId ?? null, rooms: tableRooms },
      ).then(
        (res) =>
          res ??
          (handle(request as never, env as never, ctx as never) as unknown as Promise<Response>),
      )
    }
    return handle(request as never, env as never, ctx as never) as unknown as Promise<Response>
  },

  /**
   * The Cron Triggers (`wrangler.jsonc`'s `triggers`): hourly, waiting feedback
   * filed as GitHub issues (`server/feedback.ts`); nightly, every table's room into R2.
   */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === FEEDBACK_CRON) {
      const result = await sweepFeedback(
        env.SHARED,
        env.GITHUB_FEEDBACK_TOKEN,
        controller.scheduledTime,
      )
      console.log(JSON.stringify({ evt: 'feedback-sweep', ...result }))
      return
    }
    if (env.ARCHIVE === undefined) return
    await backUpTables(d1Sql(env.SHARED), env.ARCHIVE, dumpTable, controller.scheduledTime)
  },
}
