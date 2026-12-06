/** The Worker's bindings and secrets (`wrangler.jsonc`), as the server routes read them. */
export type Env = {
  /** The shared D1 database: accounts, sessions and saved characters (`migrations/`). */
  SHARED: D1Database
  /** The Discord application's OAuth client, secrets both. Unset, sign-in answers 503. */
  DISCORD_CLIENT_ID?: string
  DISCORD_CLIENT_SECRET?: string
}
