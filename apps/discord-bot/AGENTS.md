# Discord bot

`/duality` rolls, lookups and a signed-in player's characters, on Discord's HTTP
interactions: one Cloudflare Worker (`src/worker.ts`), no gateway, no token at runtime.
The decision is [ADR-003](../../docs/adr/003-discord-bot.md); setup is
[docs/ops/discord-bot.md](../../docs/ops/discord-bot.md).

- **Never add `discord.js`** (it cannot run on workerd). Wire types come from
  `discord-api-types`; nothing else from Discord.
- Every command is one subcommand of `/duality` (`src/commands.ts`), plus the message
  menu "Look up in the SRD". Every reply is a Components V2 container built by
  `src/components.ts`, which alone enforces Discord's limits and empties
  `allowed_mentions`, so player text never pings.
- Data comes from `daggerheart-reference`. From `apps/web` it imports only the Builder's
  plain rules (`builder/character.ts`, `rolls.ts`, `rests.ts`) and `campaigns/campaign.ts`
  constants, never React or browser code. It holds no database: it asks the site's
  `BotGateway` (`SITE`, `src/store.ts`), and writes only what `src/play.ts` writes (ADR-003).
- Errors and denials are ephemeral. A private roll is posted from the result in its
  button, never re-rolled; only the roller can press "Roll again".
- Posted buttons live forever: never reuse a retired `customId` action (`src/customId.ts`).
- Rules text in a reply is SRD text only, with its page, and the fine print
  "Daggerheart™ Compatible. Terms at Daggerheart.com.". Never "Daggerheart" in a name.

```bash
bun --filter discord-bot test
bun --filter discord-bot gen:command-list   # after changing a command: the /bot/ page's list
bun --filter discord-bot gen:sample-replies # after changing a roll or lookup card: the /bot/ page's pictures
op run --env-file=ops/discord-bot.op.env -- bun --filter discord-bot register
```
