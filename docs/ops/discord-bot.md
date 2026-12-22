# Discord bot: setup

The bot (`apps/discord-bot`, [ADR-003](../adr/003-discord-bot.md)) is the Discord application
"Duality.town" (id `1578917041828663308`), the same one sign-in uses. Its Worker is
`duality-discord-bot`, deployed by the `bot` job of `.github/workflows/deploy.yml`
(`tools/workers-builds.ts deploy-bot`, [deploys.md](deploys.md)), which also registers the slash commands.

## Once

0. **Its deploy.** Nothing to set up beyond the 1Password keys in [deploys.md](deploys.md). If the
   Worker still has a Workers Builds connection (Settings > Builds), disconnect it.
1. **Public key.** Set in `apps/discord-bot/cloudflare.config.ts` from Developer Portal > General Information (public, not a secret). Change it there if the app is ever replaced.
2. **Interactions Endpoint URL.** Same page: `https://duality-discord-bot.alxjrvs.workers.dev/`.
   Discord checks it on save (a signed ping, then a bad signature it expects a 401 for), so the Worker
   must be deployed with the key first.
3. **Installation.** Installation page: tick Guild Install and User Install, Install Link "Discord
   Provided Link". Guild Install: scopes `applications.commands` and `bot`, permissions View
   Channels and Send Messages (posting a live table's moments needs the bot in the server). User
   Install: scope `applications.commands`.
   Description: "Duality Dice, loot and SRD lookups. Daggerheart™ Compatible. Terms at Daggerheart.com."
4. **Commands.** From the repo root:

   ```bash
   op run --env-file=ops/discord-bot.op.env -- bun --filter discord-bot register
   ```

   `DISCORD_GUILD_ID=<server id>` registers them on one server instead, where they show at once.
   It is the kit's `deployCommandsFromEnv`, so `--clear-guild` (after a global register) and
   `--clear` work here too.
   Every production deploy of the bot also registers them, with `DUALITY_DISCORD_CLIENT_ID` and
   `DUALITY_DISCORD_CLIENT_SECRET` from the kith-town-ci 1Password Environment ([deploys.md](deploys.md)).

## Check

`curl https://duality-discord-bot.alxjrvs.workers.dev/health` answers
`{"ok":true,...}` when the id and key are set and the database is bound. Workers Logs keep one line
per interaction: its type and command, never who.
