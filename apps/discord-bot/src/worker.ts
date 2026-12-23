/**
 * The bot's Worker: Discord's HTTP interactions endpoint (the application's
 * Interactions Endpoint URL points here), as salvageunion.io's su-discord-bot.
 *
 * Every request is verified against the application's public key before it is
 * parsed (the kit's `verifyDiscordRequest`, with Discord's five-minute replay
 * window); every answer goes back in the HTTP response, so no answer needs the bot
 * token; `/duality bind` asks with it whether the bot can post there (posting.ts). It holds no database: accounts and sheets are the site's, asked over the `SITE` binding
 * (store.ts). `GET /health` says whether it is configured.
 *
 * Nothing runs at module scope: workerd forbids randomness and I/O there, and
 * the SRD index is built on first use (`reference.ts`).
 */

import {
  type APIInteraction,
  InteractionResponseType,
  InteractionType
} from 'discord-api-types/v10'
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyDiscordRequest } from 'kithtown/bot'
import { reportError } from 'kithtown/worker/errors'
import { handle } from './commands'
import { notice } from './components'
import type { BotStore } from './store'

export type Env = {
  DISCORD_APPLICATION_ID: string
  DISCORD_PUBLIC_KEY: string
  /** duality.town's `BotGateway` (store.ts): every account, sheet and binding the bot reads or writes. */
  SITE?: BotStore
  /** The bot token, a secret: the relay posts with it (`./relay.ts`), and bind asks whether it can. Unset, nothing posts. */
  DISCORD_TOKEN?: string
  /** Staging only, a secret: the Staging channel's webhook, where every post goes instead (`./relay.ts`). */
  DISCORD_WEBHOOK_URL?: string
}

/** One log line per interaction, so usage can be counted per command; never who. */
function nameOf(i: APIInteraction): string | null {
  const d = i.data as
    | { name?: string; custom_id?: string; options?: { name: string }[] }
    | undefined
  if (!d) return null
  if (d.custom_id) return `button:${d.custom_id.split(':')[0]}`
  return [d.name, d.options?.[0]?.name].filter(Boolean).join(' ') || null
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: { waitUntil(work: Promise<unknown>): void }
  ): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (request.method === 'GET' && pathname === '/health') {
      const configured = {
        applicationId: Boolean(env.DISCORD_APPLICATION_ID),
        publicKey: Boolean(env.DISCORD_PUBLIC_KEY),
        site: Boolean(env.SITE),
        token: Boolean(env.DISCORD_TOKEN)
      }
      const ok = configured.applicationId && configured.publicKey
      return Response.json({ ok, configured }, { status: ok ? 200 : 503 })
    }
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

    // The raw body, verified before it is parsed: a re-serialised body need not match its signature.
    const body = await request.text()
    const valid = await verifyDiscordRequest({
      publicKey: env.DISCORD_PUBLIC_KEY ?? '',
      signature: request.headers.get(SIGNATURE_HEADER),
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      rawBody: body
    })
    // Discord probes this when the URL is saved: a bad signature must get a 401.
    if (!valid) return new Response('invalid request signature', { status: 401 })

    let interaction: APIInteraction
    try {
      interaction = JSON.parse(body) as APIInteraction
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    console.log(
      JSON.stringify({ evt: 'interaction', type: interaction.type, name: nameOf(interaction) })
    )
    try {
      return Response.json(
        await handle(interaction, {
          store: env.SITE ?? null,
          token: env.DISCORD_TOKEN,
          waitUntil: ctx && (work => ctx.waitUntil(work))
        })
      )
    } catch (error) {
      // A Workers Issue, with the stack: the command's name, never who or what they typed.
      reportError(error, { evt: 'error', name: nameOf(interaction) })
      if (interaction.type === InteractionType.ApplicationCommandAutocomplete)
        return Response.json({
          type: InteractionResponseType.ApplicationCommandAutocompleteResult,
          data: { choices: [] }
        })
      return Response.json({
        type: InteractionResponseType.ChannelMessageWithSource,
        data: notice('Something went wrong', 'That didn’t work. Try again in a moment.')
      })
    }
  }
}
