import { bindings, type ConfigContext, defineConfig } from 'cf/config'

/**
 * The Discord bot's Workers: HTTP interactions on a Worker of its own, as salvageunion.io's
 * su-discord-bot (docs/adr/003-discord-bot.md). The Discord application's Interactions Endpoint
 * URL points at the live one's workers.dev address. With `--mode staging` it is staging's bot
 * (docs/ops/deploys.md), which only posts, to the one Staging channel through that channel's
 * webhook (the secret DISCORD_WEBHOOK_URL, src/relay.ts): it holds no bot token, and Discord
 * sends every command to the live bot. Deployed by tools/workers-builds.ts `deploy-bot`, after
 * the site; the build's own settings are in wrangler.config.ts.
 */

interface Target {
  readonly name: string
  readonly workersDev: boolean
  /** The site's Worker this bot asks. */
  readonly site: string
}

const PRODUCTION: Target = {
  name: 'duality-discord-bot',
  workersDev: true,
  site: 'duality-town'
}

const STAGING: Target = {
  name: 'duality-discord-bot-staging',
  workersDev: false,
  site: 'duality-town-staging'
}

/** What a mode builds. A mistyped one throws: falling through would ship it to production. */
function targetOf(mode: string | undefined): Target {
  switch (mode) {
    case 'staging':
      return STAGING
    case 'production':
    case 'development':
    case undefined: // `cf dev`
      return PRODUCTION
    default:
      throw new Error(`cloudflare.config.ts: '${mode}' is no mode of ours (production, staging)`)
  }
}

export default defineConfig((ctx: ConfigContext) => {
  const target = targetOf(ctx.mode)
  return {
    worker: {
      name: target.name,
      entrypoint: 'src/index.ts',
      workersDev: target.workersDev,
      // No `nodejs_compat`: nothing here needs Node, and the shim would hide a Node-only import.
      compatibilityDate: '2026-07-13',
      // Workers Logs, traces, and Issues: the error tracker. Issues groups
      // uncaught exceptions, 5xx answers and every `console.error` (`reportError`,
      // kithtown/worker/errors) and alerts on them from
      // the dashboard (docs/ops/observability.md). The observability gate (gates.config.ts)
      // requires all three.
      observability: { enabled: true, issues: { enabled: true }, traces: { enabled: true } },
      env: {
        // Public, not secrets: the application id is in every invite link, and the
        // public key only verifies Discord's signatures. The bot needs no token: it
        // answers every interaction in its HTTP response.
        DISCORD_APPLICATION_ID: bindings.text('1578917041828663308'),
        DISCORD_PUBLIC_KEY: bindings.text(
          '137ebf67cff7e686b5695fffd748d12bfd2c87e6c795c4cb0f218b5ae01b895b'
        ),
        // duality.town's `BotGateway` (apps/web/src/worker.ts), the bot's way to
        // accounts, sheets, campaigns, channel bindings and the feedback desk
        // (src/store.ts), as salvageunion.io's bot reaches its site. The bot holds no
        // database: the site keeps the data and its deploy, which runs first, applies
        // the migrations. Only a Worker on this account can bind it; the `caller`
        // prop is checked there.
        SITE: bindings.worker({
          worker: target.site,
          exportName: 'BotGateway',
          props: { caller: 'duality-discord-bot' }
        })
      }
    }
  }
})
