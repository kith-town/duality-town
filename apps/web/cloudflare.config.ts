import { bindings, type ConfigContext, defineConfig, exports, triggers } from 'cf/config'

/**
 * The site's Workers on Workers Static Assets: `duality-town` (duality.town) and, with
 * `--mode staging`, `duality-town-staging` (staging.duality.town), where every green main lands
 * first (docs/ops/deploys.md). One shape for both, so a new binding reaches both; `PRODUCTION`
 * and `STAGING` hold only what differs. The Astro build reads this and writes what
 * `cf deploy --prebuilt` ships.
 */

interface Target {
  readonly name: string
  readonly env: 'production' | 'staging'
  readonly workersDev: boolean
  readonly domains: string[]
  readonly usage: string
  /** Any integers unique on the account; the family's other sites have their own. */
  readonly rateLimits: { readonly errors: string; readonly usage: string }
  /** tools/workers-builds.ts migrates the same ids. */
  readonly database: { readonly name: string; readonly id: string }
  readonly portraits: string
  readonly archive: string
  /** The KV namespace's id. */
  readonly sessions: string
  readonly kith: string
  readonly bot: string
  /** Secrets read from apps/web/.dev.vars. On a deployed Worker they are set by hand, never here. */
  readonly localSecrets?: readonly string[]
}

const PRODUCTION: Target = {
  name: 'duality-town',
  env: 'production',
  workersDev: true,
  // `www` is attached so a Redirect Rule can 301 it to the apex.
  // daggerheart.town, the first name (registered on this account), is attached
  // for the same reason: its zone's Redirect Rule 301s every path to
  // https://duality.town, so nothing is ever served under the Daggerheart Name
  // Mark (DPCGL §2.5). The rules live in the dashboard (docs/ARCHITECTURE.md).
  domains: ['duality.town', 'www.duality.town', 'daggerheart.town', 'www.daggerheart.town'],
  usage: 'duality_town_usage',
  rateLimits: { errors: '1001', usage: '1101' },
  database: { name: 'dh-shared', id: 'b6bfe2cb-33d9-41d1-af14-d43c92292a4c' },
  portraits: 'dh-portraits',
  archive: 'dh-archive',
  sessions: '7553cb1ada024822a5b0b303bb4d262f',
  kith: 'kith',
  bot: 'duality-discord-bot'
}

// Storage of its own and the staging Kith.town and bot, never a live one.
const STAGING: Target = {
  name: 'duality-town-staging',
  env: 'staging',
  workersDev: false,
  domains: ['staging.duality.town'],
  usage: 'duality_town_staging_usage',
  rateLimits: { errors: '2011', usage: '2101' },
  database: { name: 'dh-shared-staging', id: '477a909d-097f-42b8-aa77-7f9e5844d639' },
  portraits: 'dh-portraits-staging',
  archive: 'dh-archive-staging',
  sessions: 'a9f2d2a0955f483888606ce3b4035907',
  kith: 'kith-staging',
  bot: 'duality-discord-bot-staging'
}

// This computer: `astro dev`, or a build to sign in on (docs/ops/secrets.md). Its name is the live
// Worker's, which the bot's and Kith's local Workers bind.
const LOCAL: Target = {
  ...PRODUCTION,
  localSecrets: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET']
}

/** What a mode builds. A mistyped one throws: falling through would ship it to production. */
function targetOf(mode: string | undefined): Target {
  switch (mode) {
    case 'staging':
      return STAGING
    case 'development':
      return LOCAL
    case 'production':
    case undefined:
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
      // The adapter's handler, wrapped so the Worker also exports the table rooms
      // and serves their sockets (src/worker.ts).
      entrypoint: 'src/worker.ts',
      compatibilityDate: '2026-07-13',
      compatibilityFlags: ['nodejs_compat'],
      workersDev: target.workersDev,
      domains: target.domains,
      // Workers Logs, traces, and Issues: the error tracker. Issues groups
      // uncaught exceptions, 5xx answers and every `console.error` (`reportError`
      // and the browser's reports, kithtown/worker/errors) and alerts on them from
      // the dashboard (docs/ops/observability.md). The observability gate (gates.config.ts)
      // requires all three.
      observability: { enabled: true, issues: { enabled: true }, traces: { enabled: true } },

      // The nightly room backup, at 07:00 UTC, and the hourly sweep of feedback and
      // of characters Kith.town hasn't heard of, at :23
      // (src/worker.ts `scheduled`; FEEDBACK_CRON in src/server/feedback.ts).
      triggers: [
        triggers.scheduled({ schedule: '0 7 * * *' }),
        triggers.scheduled({ schedule: '23 * * * *' })
      ],

      // Secrets are set on the Workers by hand (docs/ops/secrets.md); a deploy keeps them.
      env: {
        ...Object.fromEntries((target.localSecrets ?? []).map(name => [name, bindings.secret()])),
        ASSETS: bindings.assets(),
        // Anonymous page counts (kithtown/worker/usage): a site, an event and
        // a route with ids taken out, nothing about the person. Read in the dashboard.
        USAGE: bindings.analyticsEngineDataset({ name: target.usage }),
        // At most 30 browser error reports a minute per address.
        ERROR_REPORT_LIMIT: bindings.rateLimit({
          namespace: target.rateLimits.errors,
          simple: { limit: 30, period: 60 }
        }),
        // At most 120 page counts a minute per address.
        USAGE_LIMIT: bindings.rateLimit({
          namespace: target.rateLimits.usage,
          simple: { limit: 120, period: 60 }
        }),
        // The shared database (D1): accounts, sessions and saved characters
        // (src/server/). Its tables are migrations/*.sql, applied by the deploy
        // before the Worker ships (tools/workers-builds.ts).
        SHARED: bindings.d1(target.database),
        // Character artwork a signed-in player uploads to their sheet (src/server/portraits.ts).
        PORTRAITS: bindings.r2({ name: target.portraits }),
        // The nightly backup of every live table's room (src/server/table/backup.ts),
        // private, never served.
        ARCHIVE: bindings.r2({ name: target.archive }),
        // The KV namespace the Astro adapter asks for, by id so a deploy never makes another.
        SESSION: bindings.kv({ id: target.sessions }),
        // Kith's gateway (docs/adr/006-kith-managed-tables.md): the Kith table a live table is
        // linked to, read as whoever is looking, and a player's answer to its next session.
        // Kith names this site (`props.site`) in its allowlist. Unbound, a table plays on
        // without it.
        KITH: bindings.worker({
          worker: target.kith,
          exportName: 'KithGateway',
          props: { site: 'duality-town' }
        }),
        // Cloudflare Email Sending (duality.town is onboarded): feedback notes, to
        // feedback@duality.town (src/server/feedback.ts). SITE_ENV marks staging's.
        EMAIL: bindings.sendEmail({ allowedSenderAddresses: ['feedback@duality.town'] }),
        SITE_ENV: bindings.text(target.env),
        // This site's own bot (apps/discord-bot/src/relay.ts): a live table's moments posted
        // to its campaign's bound channel (src/server/table/moments.ts). Unbound, nothing posts.
        BOT: bindings.worker({ worker: target.bot, exportName: 'Relay' })
      },

      // The live tables' rooms (docs/adr/004-live-table.md, src/server/table/),
      // SQLite Durable Objects reached through `exports` from `cloudflare:workers`,
      // as salvageunion.io's rooms, so no Durable Object binding is needed.
      // A class is retired with a `deleted` tombstone, which drops every table's
      // data: never without Jrvs's go.
      exports: { TableRoom: exports.durableObject({ storage: 'sqlite' }) }
    }
  }
})
