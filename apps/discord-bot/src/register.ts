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
 * Global by default. With `DISCORD_GUILD_ID` set and no flag, it registers on
 * that test server alone, where they update at once, as it always has, so a try-out
 * never replaces the live set; `--clear-guild` and `--clear` are the kit's flags.
 */
import { deployCommandsFromEnv } from 'kithtown/bot'
import { COMMANDS } from './commands'
import { entryPointCommand } from './entryPoint'

// The client ID is the application's id: the kit names it DISCORD_APPLICATION_ID.
const env = { ...process.env }
env.DISCORD_APPLICATION_ID ||= env.DISCORD_CLIENT_ID

// A test server named with no flag means that server alone, never a global register.
const argv =
  process.argv.length <= 2 && env.DISCORD_GUILD_ID ? [...process.argv, '--guild'] : process.argv

try {
  // The Activity's Entry Point command rides along: Discord refuses a set without it.
  await deployCommandsFromEnv([...COMMANDS, entryPointCommand], env, argv)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
