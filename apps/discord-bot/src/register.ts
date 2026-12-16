/**
 * Register the bot's commands with Discord (`bun --filter discord-bot register`):
 * the kit's `deployCommandsFromEnv` (`kithtown/bot`), the one way every family
 * site registers. A local CLI and a deploy step, never imported by the Worker.
 *
 * It signs in as the application with the OAuth client the site's sign-in
 * already uses (client credentials), so the bot needs no bot token. From the
 * repo root:
 *
 *   op run --env-file=ops/discord-bot.op.env -- bun --filter discord-bot register
 *
 * Global by default. `-- --guild` registers on `DISCORD_GUILD_ID` alone, where
 * they update at once; `--clear-guild` and `--clear` are the kit's too.
 */
import { deployCommandsFromEnv } from 'kithtown/bot'
import { COMMANDS } from './commands'

// The client ID is the application's id: the kit names it DISCORD_APPLICATION_ID.
const env = { ...process.env }
env.DISCORD_APPLICATION_ID ||= env.DISCORD_CLIENT_ID

try {
  await deployCommandsFromEnv(COMMANDS, env)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
