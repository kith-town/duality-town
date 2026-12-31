# ADR-003: The Discord bot, on HTTP interactions and its own Worker

## Decision

The bot is `apps/discord-bot`, a second Worker (`duality-discord-bot`) answering Discord's HTTP
interactions, as SU-SRD's `su-discord-bot` (its ADR-033): no gateway, no `discord.js`. Everything
hangs off one command, `/duality`, as SU's hangs off `/su`, plus the message menu "Look up in the SRD".

It mirrors SU's bot where Daggerheart has the same thing: dice (`roll` is the Duality Dice,
`dice` any notation), tables (`loot`, the SRD's d12 loot tables), `lookup` with autocomplete, the
message menu, `me`, and `sheet`; `campaign` stands where SU's `games` does.

Three choices differ from SU's, each smaller:

- **No token to answer.** Every answer goes back in the interaction's HTTP response. The bot token
  (`DISCORD_TOKEN`) is only for posting a live table's moments, and for `bind` to say when it can't. SU defers and
  edits messages with a bot token; nothing here takes long enough to need it.
- **Commands registered with the sign-in OAuth client** (client credentials,
  `applications.commands.update`), so the one Discord application "Duality.town" serves sign-in and
  the bot, and registering needs no bot token.
- **It asks the site** (superseded "D1 directly", Dec 2026). The bot binds the site's
  `BotGateway` entrypoint (`SITE`, props `caller: duality-discord-bot`), as SU's bot does, and holds
  no database: accounts, characters, campaigns, channel bindings and feedback are the site's, read
  and written in `apps/web/src/server/botStore.ts`. The rules stay in the bot (`src/play.ts`); each
  write names the `updated_at` it read and the site refuses it if the row moved on. The contract is
  `discord-bot/store`.

## Not done

- **Ours alone:** `bind` also feeds a campaign's Fear, which SU has no like of.
- **The full sheet comes from the Builder's own code.** `sheet` runs `upgrade` and `derive` from
  `apps/web/src/builder/character.ts`, so Evasion, thresholds, maxima, weapon damage and the loadout
  match the site exactly. That file and its `data.ts` are plain TypeScript over the reference JSON, so
  the Worker bundles them; if they ever need the browser, move them to a package first. A body
  `derive` can't read falls back to a short card instead of an error.
- **Card layout (2026-12 design pass).** Every card is: `## Name`, one `-#` line saying what it is,
  its numbers in bold labels, a separator, the body, a separator, the fine print, then buttons.
  No kicker line above the name; dice faces are inline-code chips; tracks are drawn as on the sheet
  (`■□` for Hit Points, Stress and Armor Slots, `◆◇` for Hope and Fear).

## Play from a sheet (2026-12)

`trait`, `attack`, `mark`, `damage` and `rest` play a signed-in player's saved character, and
`bind`/`unbind` tie a server channel to one of the GM's campaigns (`src/binding.ts`).

- **The Builder's rules, not a copy.** Rolls, gains, damage dice and rests come from
  `apps/web/src/builder/rolls.ts` and `rests.ts`, and the sheet from `character.ts`, so a roll in
  Discord marks the sheet as its dice tray does. Every die is RANDSUM's, and every roll card ends
  with the RANDSUM footer.
- **What the bot writes.** The asker's own character (its `play` only, through `clampPlay`), the
  bound campaign's `fear`, and `discord_channels` (migration 0005). Each write bumps `updatedAt`, so
  the site's sync takes it as the newest edit, and is conditional on the row's `updated_at` being
  the one read, so it never overwrites an edit it didn't see. A signed-in tab pulls again when it
  comes back into view, so a mark made in Discord shows up there.
- **Who may do what.** Only your own characters. Binding needs a server channel and Manage
  Channels, and the campaign must be yours; unbinding needs either. In a bound channel a sheet roll
  with Fear (not a reaction) gives the GM a Fear, and a rest gives the 1d4 (short) or 1d4 + PCs
  (long) the SRD names (p.52), up to 12. Plain `/duality roll` feeds nothing, since its buttons
  re-roll and re-post.
- **A shared channel.** Campaigns may share a channel (Jrvs, Dec 31), so `bind` adds one beside
  whatever is there and `unbind` lets go of one. A sheet's roll or rest there is for the campaign
  the player is in, or of several the one that character plays in; where that doesn't settle it, the
  bot asks for the `campaign` option before anything is rolled or marked. A post in a shared channel
  names its campaign (`nameWhereShared`).
- **Rolls from the site.** A roll a player makes on their sheet, once their campaign's table has it,
  posts as a card in the channel the GM bound with `bind` (`apps/web/src/server/table/moments.ts`,
  `src/rollPost.ts`), never in the one Kith.town gave the campaign (`discord_channels.kith_table`),
  which is for schedules and news. With no channel bound by hand, rolls post nowhere. The table's
  moments go to Kith.town's channel, or with none to the GM's.
- **The X-Card.** `/duality x-card` pauses a campaign the asker runs or sits in (`src/stop.ts`): the
  one named, else theirs in the channel, else their only one; otherwise it asks, and nothing is up until they
  pick. It is the site's own press (`apps/web/src/server/stopByBot.ts`), so Kith.town runs it and only
  the GM learns who. Its answers are always ephemeral.
- **Left out.** A live table's Fear (ADR-004, when it lands) is held in its room while it runs; the
  bot writes the campaign, not the room. Companion Experiences, ally and together options on
  downtime moves, and per-rest uses of cards are on the site only.
