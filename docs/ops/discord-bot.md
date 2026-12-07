# Discord bot: setup

The bot (`apps/discord-bot`, [ADR-003](../adr/003-discord-bot.md)) is the Discord application
"Duality.town" (id `1578917041828663308`), the same one sign-in uses. Its Worker is
`duality-discord-bot`, deployed by every `main` build after the site (`tools/workers-builds.ts deploy`).

## Once

1. **Public key.** Discord Developer Portal > Duality.town > General Information: copy the Public Key
   into `DISCORD_PUBLIC_KEY` in `apps/discord-bot/wrangler.jsonc` (public, not a secret) and merge.
   Until it is set the Worker refuses every request and `/health` answers 503.
2. **Interactions Endpoint URL.** Same page: `https://duality-discord-bot.<account subdomain>.workers.dev/`.
   Discord checks it on save (a signed ping, then a bad signature it expects a 401 for), so the Worker
   must be deployed with the key first.
3. **Installation.** Installation page: tick Guild Install and User Install, Install Link "Discord
   Provided Link", scope `applications.commands` for both. No bot permissions are needed.
   Description: "Duality Dice, loot and SRD lookups. Daggerheart™ Compatible. Terms at Daggerheart.com."
4. **Commands.** From the repo root:

   ```bash
   op run --env-file=ops/discord-bot.op.env -- bun --filter discord-bot register
   ```

   `DISCORD_GUILD_ID=<server id>` registers them on one server instead, where they show at once.
   To register on every deploy instead, add `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` as build
   secrets in the duality-town Worker's Settings > Builds.

## Check

`curl https://duality-discord-bot.<account subdomain>.workers.dev/health` answers
`{"ok":true,...}` when the id and key are set and the database is bound. Workers Logs keep one line
per interaction: its type and command, never who.
