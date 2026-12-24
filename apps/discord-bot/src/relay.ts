/**
 * The relay: the site Worker asking the bot to post into a campaign's bound
 * channel, over its `BOT` service binding (apps/web/cloudflare.config.ts), never from
 * the internet. The kit's relay (`kithtown/bot/relay`) carries the post and
 * answers every failure in words; this bot gives it its own design.
 *
 * Posting needs the bot token (`DISCORD_TOKEN`, a secret): every other reply
 * goes back in an interaction's response, but here there is no interaction to
 * answer. Unset, the relay says posting is not set up and nothing posts.
 * Staging holds a webhook instead (`DISCORD_WEBHOOK_URL`): whatever channel a
 * post names, it lands in the one Staging channel.
 *
 * A live table's moments post (`apps/web/src/server/table/moments.ts`): a
 * session started, a countdown triggered, a player sat down. So does its stop
 * sign, where Kith.town did not post it (`apps/web/src/server/stop.ts`). A roll made on a
 * player's sheet posts as its card (`./rollPost.ts`), this game's own addition to the relay.
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import { createRelay } from 'kithtown/bot/relay'
import { reportError } from 'kithtown/worker/errors'
import { POST_ROLL_PATH } from '../../web/src/table/protocol'
import { design } from './relayDesign'
import { postRoll } from './rollPost'
import type { Env } from './worker'

/** @public The site's way to post (its `BOT` service binding names it as its `entrypoint`). */
export class Relay extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    return createRelay({
      token: this.env.DISCORD_TOKEN,
      ...(this.env.DISCORD_WEBHOOK_URL
        ? { webhook: { url: this.env.DISCORD_WEBHOOK_URL, name: 'Duality.town staging' } }
        : {}),
      design,
      routes: { [POST_ROLL_PATH]: postRoll },
      onError: error => reportError(error, { evt: 'relay' })
    })(request)
  }
}
