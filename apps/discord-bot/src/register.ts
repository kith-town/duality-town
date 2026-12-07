/**
 * Register the bot's commands with Discord (`bun --filter discord-bot register`).
 * A local CLI and a deploy step, never imported by the Worker.
 *
 * It signs in as the application with the OAuth client the site's sign-in
 * already uses (client credentials, scope `applications.commands.update`), so
 * the bot needs no bot token at all. From the repo root:
 *
 *   op run --env-file=ops/discord-bot.op.env -- bun --filter discord-bot register
 *
 * Global commands by default; `DISCORD_GUILD_ID` registers them on one test
 * server instead, where they update at once.
 */
import { COMMANDS } from './commands'

const API = 'https://discord.com/api/v10'

function need(key: string): string {
  const v = process.env[key]
  if (!v) {
    console.error(`Missing ${key}: run under \`op run --env-file=ops/discord-bot.op.env\`.`)
    process.exit(1)
  }
  return v
}

const id = need('DISCORD_CLIENT_ID')
const secret = need('DISCORD_CLIENT_SECRET')
const guild = process.env.DISCORD_GUILD_ID

const tokenRes = await fetch(`${API}/oauth2/token`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
  },
  body: new URLSearchParams({
    grant_type: 'client_credentials',
    scope: 'applications.commands.update',
  }),
})
if (!tokenRes.ok) {
  // Discord's status only: its body can echo the request.
  console.error(`Discord refused the client credentials (${tokenRes.status}).`)
  process.exit(1)
}
const { access_token } = (await tokenRes.json()) as { access_token: string }

const url = guild
  ? `${API}/applications/${id}/guilds/${guild}/commands`
  : `${API}/applications/${id}/commands`
const res = await fetch(url, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
  body: JSON.stringify(COMMANDS),
})
if (!res.ok) {
  console.error(`Registering failed (${res.status}): ${(await res.text()).slice(0, 2000)}`)
  process.exit(1)
}
const saved = (await res.json()) as unknown[]
console.log(`Registered ${saved.length} commands ${guild ? `on server ${guild}` : 'globally'}.`)
