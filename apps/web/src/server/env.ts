/** The Worker's bindings and secrets (`cloudflare.config.ts`), as the server routes read them. */
import type { RelayBinding } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import type { RateLimiter } from 'kithtown/worker/errors'
import type { UsageDataset } from 'kithtown/worker/usage'

export type Env = {
  /** The site's static files (`cloudflare.config.ts`'s `assets`). */
  ASSETS: Fetcher
  /** The shared D1 database: accounts, sessions and saved characters (`migrations/`). */
  SHARED: D1Database
  /** Character artwork, the R2 bucket `dh-portraits` (`portraits.ts`). Unset, uploads answer 503. */
  PORTRAITS?: R2Bucket
  /**
   * The nightly backup of every live table's room, the private R2 bucket
   * `dh-archive` (`table/backup.ts`). Unset, the nightly run backs up nothing.
   */
  ARCHIVE?: R2Bucket
  /** The Discord application's OAuth client, secrets both. Unset, sign-in answers 503. */
  DISCORD_CLIENT_ID?: string
  DISCORD_CLIENT_SECRET?: string
  /** Cloudflare Email Sending, for feedback notes (`feedback.ts`). Unset, they wait, a week at most. */
  EMAIL?: SendEmail
  /** Which site this is: a note from `staging` says so. */
  SITE_ENV?: 'production' | 'staging'
  /** Rate limit on the browser's error reports, per address (`kithtown/worker/errors`). */
  ERROR_REPORT_LIMIT?: RateLimiter
  /** Anonymous page counts, an Analytics Engine dataset (`kithtown/worker/usage`). Unset, nothing is counted. */
  USAGE?: UsageDataset
  /** Rate limit on page counts, per address (`worker.ts`). Unset, there is none. */
  USAGE_LIMIT?: RateLimiter
  /**
   * Kith's gateway (`cloudflare.config.ts`, docs/adr/006-kith-managed-tables.md): the
   * Kith table a live table is linked to. Unset, no table shows one.
   */
  KITH?: KithBinding
  /**
   * This site's bot (`cloudflare.config.ts`, its `Relay` entrypoint): a live table's
   * moments to its campaign's bound channel (`table/moments.ts`). Unset, nothing posts.
   */
  BOT?: RelayBinding
}
