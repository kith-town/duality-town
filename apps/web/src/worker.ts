/**
 * The duality-town Worker, `cloudflare.config.ts`'s `entrypoint`. Astro answers every
 * request through the Cloudflare adapter's handler, as before; this module adds
 * what a Worker exports beside its `fetch`, the live tables' rooms
 * (docs/adr/004-live-table.md), and serves a table's socket ahead of Astro, so
 * the room's `101` answer reaches the browser as the room made it. The
 * browser's error reports are answered here too (`kithtown/worker/errors`), and its page counts
 * (`kithtown/worker/usage`: no cookie, no address, no account), and every address inside
 * the two apps gets its app's page with its own preview (`server/appPage.ts`). Its Cron
 * Trigger backs up every table's room to R2 each night (`server/table/backup.ts`)
 * and each hour emails waiting feedback (`server/feedback.ts`).
 * `KithSite` is Kith's door in: it links campaigns, sends its copies of them, and asks who plays whom.
 * `BotGateway` is the Discord bot's: its accounts, sheets and bindings (`server/botStore.ts`).
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import { handle } from '@astrojs/cloudflare/handler'
import type {
  Account,
  Binding,
  BotFeedback,
  BotStore,
  Bound,
  Save,
  Saved,
  StopAnswer,
  StopTable
} from 'discord-bot/store'
import type { CampaignCopy, CopyAnswer, SiteLinkAnswer, SiteLinkAsk } from 'kithtown/client'
import {
  type KithSiteAnswer as Answer,
  type CharactersInput,
  fromKith,
  type KithPersonInput,
  type KithSite as KithSiteContract,
  type PlayedCharacter,
  type SiteAccount,
  type StoppedAnswer,
  type StoppedInput
} from 'kithtown/kith/worker'
import { ERROR_REPORT_PATH, handleErrorReport } from 'kithtown/worker/errors'
import type { FeedbackRefusal } from 'kithtown/worker/feedback'
import { handleUsage, USAGE_PATH } from 'kithtown/worker/usage'
import { pageForAddress } from './lib/router'
import { appPage } from './server/appPage'
import { identityOf } from './server/auth/index'
import { botStore } from './server/botStore'
import { d1Sql } from './server/db'
import type { Env } from './server/env'
import { FEEDBACK_CRON, sweepFeedback } from './server/feedback'
import { ACCOUNT_PAGE, kithOf } from './server/kithTables'
import { stopped } from './server/stop'
import { backUpTables } from './server/table/backup'
import { dumpTable, tableRooms } from './server/table/rooms'
import { socketTableId, tableSocket } from './server/tables'
import { usageRoute } from './server/usageRoute'

export { TableRoom } from './server/table/durable'

/**
 * Kith's door in, by service binding (Kith's `cloudflare.config.ts` names this
 * entrypoint). Only a Worker on this Cloudflare account can bind it; that is
 * the access control. The `caller` prop is a label, so a binding made for
 * something else (a preview, a test) is refused rather than trusted.
 */
export class KithSite
  extends WorkerEntrypoint<Env, { caller?: string }>
  implements KithSiteContract
{
  /** Whether somebody has an account here, for Kith's Account page. Reads only. */
  account(input: KithPersonInput): Promise<SiteAccount> {
    return this.#calls().account(input)
  }

  /** A linked campaign as it is on Kith now, whole. */
  campaign(copy: CampaignCopy): Promise<CopyAnswer> {
    return this.#calls().campaign(copy)
  }

  /** Link a campaign here to Kith's, or make one, and say what is here. */
  link(ask: SiteLinkAsk): Promise<SiteLinkAnswer> {
    return this.#calls().link(ask)
  }

  /** Who plays which character on a linked campaign now, asked each time Kith.town shows it. */
  characters(input: CharactersInput): Promise<Answer<{ characters: PlayedCharacter[] }>> {
    return this.#calls().characters(input)
  }

  /** A Kith campaign's stop sign, up or down, on what is linked to it here (`server/stop.ts`). */
  async stopped(input: StoppedInput): Promise<StoppedAnswer> {
    fromKith(this.ctx.props)
    return stopped(d1Sql(this.env.SHARED), tableRooms, input)
  }

  /** The kit's answers over this site's campaigns, which check who asks. Private (`#`), so RPC never offers it. */
  #calls() {
    return campaignsOf(this.env).calls(this.ctx.props, ACCOUNT_PAGE)
  }
}

const campaignsOf = (env: Env) =>
  kithOf({ sql: d1Sql(env.SHARED), rooms: tableRooms, kith: env.KITH })

/**
 * The Discord bot's door in, by service binding (the bot's `cloudflare.config.ts`
 * `SITE`): every account, sheet, campaign, channel binding and feedback note
 * it reads or writes, answered from this app's database (`server/botStore.ts`).
 * As with `KithSite`, only a Worker on this Cloudflare account can bind it; that
 * is the access control, the same reach the bot's D1 binding had. The `caller`
 * prop is a label, so a binding made for something else is refused, not trusted.
 */
export class BotGateway extends WorkerEntrypoint<Env, { caller?: string }> implements BotStore {
  account(discordId: string): Promise<Account | null> {
    return this.#store().account(discordId)
  }
  characters(accountId: string): Promise<Saved[]> {
    return this.#store().characters(accountId)
  }
  campaigns(accountId: string): Promise<Saved[]> {
    return this.#store().campaigns(accountId)
  }
  campaign(accountId: string, id: string): Promise<Saved | null> {
    return this.#store().campaign(accountId, id)
  }
  saveCharacter(save: Save): Promise<boolean> {
    return this.#store().saveCharacter(save)
  }
  saveCampaign(save: Save): Promise<boolean> {
    return this.#store().saveCampaign(save)
  }
  bindings(channelId: string, accountId: string): Promise<Binding[]> {
    return this.#store().bindings(channelId, accountId)
  }
  bind(binding: Bound & { guildId: string }): Promise<boolean> {
    return this.#store().bind(binding)
  }
  unbind(bound: Bound): Promise<void> {
    return this.#store().unbind(bound)
  }
  stopTables(accountId: string): Promise<StopTable[]> {
    return this.#store().stopTables(accountId)
  }
  pressStop(...asked: Parameters<BotStore['pressStop']>): Promise<StopAnswer> {
    return this.#store().pressStop(...asked)
  }
  liftStop(...asked: Parameters<BotStore['liftStop']>): Promise<boolean> {
    return this.#store().liftStop(...asked)
  }
  feedback(note: BotFeedback): Promise<FeedbackRefusal | null> {
    return this.#store().feedback(note)
  }

  /** The store, once the binding says it is the bot. Private (`#`), so RPC never offers it. */
  #store(): BotStore {
    if (this.ctx.props?.caller !== 'duality-discord-bot') throw new Error('not_the_bot')
    return botStore(this.env.SHARED, tableRooms, this.env.KITH, this.env.BOT, work =>
      this.ctx.waitUntil(work)
    )
  }
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url)
    // The browser's error reports (src/lib/observability.ts), ahead of Astro.
    if (pathname === ERROR_REPORT_PATH)
      return handleErrorReport(request, { app: 'web', limiter: env.ERROR_REPORT_LIMIT })
    if (pathname === USAGE_PATH) return countView(request, env)
    const id = socketTableId(pathname)
    if (id !== null) {
      const sql = d1Sql(env.SHARED)
      return tableSocket(request, id, sql, r => identityOf(r, sql), tableRooms)
    }
    // Every address inside the Builder and Campaigns is that app's page, with its own preview.
    if (pageForAddress(pathname)) {
      const sql = d1Sql(env.SHARED)
      return appPage(
        request,
        sql,
        path => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        { who: async r => (await identityOf(r, sql))?.accountId ?? null, rooms: tableRooms }
      ).then(
        res =>
          res ??
          (handle(request as never, env as never, ctx as never) as unknown as Promise<Response>)
      )
    }
    return handle(request as never, env as never, ctx as never) as unknown as Promise<Response>
  },

  /**
   * The Cron Triggers (`cloudflare.config.ts`'s `triggers`): hourly, waiting feedback
   * emailed (`server/feedback.ts`); nightly, every table's room into R2, and
   * the copies of Kith.town's campaigns checked.
   */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const sql = d1Sql(env.SHARED)
    if (controller.cron === FEEDBACK_CRON) {
      const result = await sweepFeedback(env, controller.scheduledTime)
      console.log(JSON.stringify({ evt: 'feedback-sweep', ...result }))
      return
    }
    // The backup first: the two share what one run may ask of the database.
    try {
      if (env.ARCHIVE) await backUpTables(sql, env.ARCHIVE, dumpTable, controller.scheduledTime)
    } finally {
      await campaignsOf(env).check()
    }
  }
}

/**
 * A page view (`kithtown/worker/usage`), at most 120 a minute per address
 * (`USAGE_LIMIT`) so a script cannot flood the counts. Over the limit it is
 * dropped quietly: the browser has nothing to retry.
 */
async function countView(request: Request, env: Env): Promise<Response> {
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (env.USAGE_LIMIT && !(await env.USAGE_LIMIT.limit({ key })).success)
    return new Response(null, { status: 204 })
  return handleUsage(request, env.USAGE, { site: 'duality.town', route: usageRoute })
}
