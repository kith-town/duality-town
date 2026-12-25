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
 * and each hour emails waiting feedback (`server/feedback.ts`) and tells Kith.town of
 * characters it missed (`server/kithUntold.ts`).
 * `KithSite` is Kith's door in: a table made on Kith, made here too (`server/kithSite.ts`).
 * `BotGateway` is the Discord bot's: its accounts, sheets and bindings (`server/botStore.ts`).
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import { handle } from '@astrojs/cloudflare/handler'
import type {
  Account,
  Binding,
  BotFeedback,
  BotStore,
  Save,
  Saved,
  StopAnswer,
  StopTable
} from 'discord-bot/store'
import type { CampaignCopy, CopyAnswer, SiteLinkAnswer, SiteLinkAsk } from 'kithtown/client'
import {
  type KithSiteAnswer as Answer,
  type CharactersInput,
  type KithPersonInput,
  type KithSite as KithSiteContract,
  kithSiteAnswer,
  type PlayedCharacter,
  type ProvisionCall,
  type RenamedInput,
  type Seated,
  type SeatedInput,
  type ShownInput,
  type StoppedAnswer,
  type StoppedInput,
  type UnseatInput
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
import { shown } from './server/kithAway'
import { takeCopy } from './server/kithCopy'
import { link } from './server/kithLink'
import { renamed } from './server/kithName'
import { checkCopies } from './server/kithNight'
import { characters } from './server/kithPlayed'
import {
  type AdoptInput,
  adopt,
  type Provisioned,
  provision,
  type SeatInput,
  type SiteAccount,
  seat,
  seated,
  siteAccount
} from './server/kithSite'
import { unseat } from './server/kithUnseat'
import { tellUntold } from './server/kithUntold'
import { linked, stopped } from './server/stop'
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
  implements KithSiteContract<Provisioned>
{
  /**
   * Make the GM's account, campaign and linked table here for a Kith table, or
   * find them. A refusal comes back as words for the GM; anything else is logged
   * here and reaches Kith as a bare failure, its text kept back.
   */
  provision(input: ProvisionCall): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'provision', () =>
      provision(d1Sql(this.env.SHARED), tableRooms, input)
    )
  }

  /**
   * Link a campaign made here alone to the Kith table Kith made for it (Kith's
   * back-port), once its GM has signed in to Kith. Answered as `provision` is.
   */
  adopt(input: AdoptInput): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'adopt', () => adopt(d1Sql(this.env.SHARED), input))
  }

  /**
   * Whether `discordId` has an account here, for Kith's Account page, which
   * lists a person's site accounts and links each to its own page. Reads only.
   */
  account(input: KithPersonInput): Promise<SiteAccount> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return siteAccount(d1Sql(this.env.SHARED), input)
  }

  /**
   * Seat a player who joined the Kith table on the table here linked to it,
   * found or made as `provision` makes the GM's account. Answered as `provision` is.
   */
  seat(input: SeatInput): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'seat', () =>
      seat(d1Sql(this.env.SHARED), tableRooms, input)
    )
  }

  /**
   * Take a player who left the Kith table, or was taken off it, off the table
   * here linked to it. Answered as `provision` is, with nothing more to say.
   */
  unseat(input: UnseatInput): Promise<Answer<object>> {
    return kithSiteAnswer(this.ctx.props, 'unseat', () =>
      unseat(d1Sql(this.env.SHARED), tableRooms, input)
    )
  }

  /**
   * Whether somebody is seated here on the table linked to a Kith table, and its
   * GM's Discord id: Kith's check before it seats them there for joining here.
   */
  seated(input: SeatedInput): Promise<Seated> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return seated(d1Sql(this.env.SHARED), input)
  }

  /** Hide what is linked to a Kith campaign, or show it again, as Kith does (`server/kithAway.ts`). */
  shown(input: ShownInput): Promise<{ ok: true }> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return shown(d1Sql(this.env.SHARED), tableRooms, input)
  }

  /** A Kith campaign's new name, on what is linked to it here (`server/kithName.ts`). */
  async renamed(input: RenamedInput): Promise<{ ok: true }> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return renamed(d1Sql(this.env.SHARED), tableRooms, input)
  }

  /** A linked campaign as it is on Kith now, whole (`server/kithCopy.ts`). */
  async campaign(copy: CampaignCopy): Promise<CopyAnswer> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return takeCopy(d1Sql(this.env.SHARED), tableRooms, copy)
  }

  /** Link a campaign here to Kith's, or make one, and say what is here (`server/kithLink.ts`). */
  link(ask: SiteLinkAsk): Promise<SiteLinkAnswer> {
    return kithSiteAnswer(this.ctx.props, 'link', () =>
      link(d1Sql(this.env.SHARED), tableRooms, ask)
    )
  }

  /** Who plays which character on a linked campaign now, asked each time Kith.town shows it (`server/kithPlayed.ts`). */
  characters(input: CharactersInput): Promise<Answer<{ characters: PlayedCharacter[] }>> {
    return kithSiteAnswer(this.ctx.props, 'characters', () =>
      characters(d1Sql(this.env.SHARED), tableRooms, input)
    )
  }

  /** Whether a Kith campaign is played here: asked before Kith says who pressed a stop sign. */
  async linked(input: { kithCampaignId: string }): Promise<boolean> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return linked(d1Sql(this.env.SHARED), input)
  }

  /** A Kith campaign's stop sign, up or down, on what is linked to it here (`server/stop.ts`). */
  async stopped(input: StoppedInput): Promise<StoppedAnswer> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return stopped(d1Sql(this.env.SHARED), tableRooms, input)
  }
}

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
  binding(channelId: string): Promise<Binding | null> {
    return this.#store().binding(channelId)
  }
  bind(binding: Binding & { guildId: string }): Promise<boolean> {
    return this.#store().bind(binding)
  }
  unbind(channelId: string): Promise<void> {
    return this.#store().unbind(channelId)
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

/**
 * What Kith gets back: the campaign, or why not in words for the GM. Kith's
 * caller (kith-town `apps/kith`, not yet written when this shipped, so no caller
 * reads any older shape) branches on `ok`.
 */
export type KithSiteAnswer = Answer<Provisioned>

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
   * emailed (`server/feedback.ts`) and characters Kith.town hasn't heard of said
   * (`server/kithUntold.ts`); nightly, every table's room into R2, and
   * the copies of Kith.town's campaigns checked (`server/kithNight.ts`).
   */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const sql = d1Sql(env.SHARED)
    if (controller.cron === FEEDBACK_CRON) {
      try {
        const result = await sweepFeedback(env, controller.scheduledTime)
        console.log(JSON.stringify({ evt: 'feedback-sweep', ...result }))
      } finally {
        const said = await tellUntold({ sql, rooms: tableRooms, kith: env.KITH })
        if (said.told + said.left > 0)
          console.log(JSON.stringify({ evt: 'kith-characters', ...said }))
      }
      return
    }
    // The backup first: the two share what one run may ask of the database.
    try {
      if (env.ARCHIVE) await backUpTables(sql, env.ARCHIVE, dumpTable, controller.scheduledTime)
    } finally {
      await checkCopies({ sql, rooms: tableRooms, kith: env.KITH })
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
