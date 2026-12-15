/** The Worker's bindings and secrets (`wrangler.jsonc`), as the server routes read them. */
import type { KithBinding } from 'kithtown/client'
import type { RateLimiter } from 'kithtown/worker/errors'

export type Env = {
  /** The site's static files (`wrangler.jsonc`'s `assets`). */
  ASSETS: Fetcher
  /** The shared D1 database: accounts, sessions and saved characters (`migrations/`). */
  SHARED: D1Database
  /** Character artwork, the R2 bucket `dh-portraits` (`portraits.ts`). Unset, uploads answer 503. */
  PORTRAITS?: R2Bucket
  /** The Discord application's OAuth client, secrets both. Unset, sign-in answers 503. */
  DISCORD_CLIENT_ID?: string
  DISCORD_CLIENT_SECRET?: string
  /** Rate limit on the browser's error reports, per address (`kithtown/worker/errors`). */
  ERROR_REPORT_LIMIT?: RateLimiter
  /**
   * Kith's gateway (`wrangler.jsonc`, docs/adr/006-kith-managed-tables.md): the
   * Kith table a live table is linked to. Unset, no table shows one.
   */
  KITH?: KithBinding
}
