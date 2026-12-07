# ADR-003: The Discord bot, on HTTP interactions and its own Worker

## Decision

The bot is `apps/discord-bot`, a second Worker (`duality-discord-bot`) answering Discord's HTTP
interactions, as SU-SRD's `su-discord-bot` (its ADR-033): no gateway, no `discord.js`. Everything
hangs off one command, `/duality`, as SU's hangs off `/su`, plus the message menu "Look up in the SRD".

It mirrors SU's bot where Daggerheart has the same thing: dice (`roll` is the Duality Dice,
`dice` any notation), tables (`loot`, the SRD's d12 loot tables), `lookup` with autocomplete, the
message menu, `me`, and `sheet`; `campaign` stands where SU's `games` does.

Three choices differ from SU's, each smaller:

- **No token at runtime.** Every answer goes back in the interaction's HTTP response, so the Worker
  holds only public values (application id, public key). SU defers and edits messages with a bot
  token; nothing here takes long enough to need it.
- **Commands registered with the sign-in OAuth client** (client credentials,
  `applications.commands.update`), so the one Discord application "Duality.town" serves sign-in and
  the bot, and there is no bot token to keep.
- **D1 directly, read only.** The bot binds the site's `dh-shared` and reads accounts, characters and
  campaigns by Discord id. SU asks its site through an RPC service binding because its bot also
  writes (channel bindings, Play); ours never writes, so the binding stays the simpler one. Add a
  service binding the day the bot needs to change something.

## Not done

- **Game features SU has and we don't:** `bind`/`unbind` and `play` (SU's live Play Activity) have
  no Duality.town counterpart yet. `feedback` (a GitHub issue) waits for a public issue tracker.
- **The full sheet comes from the Builder's own code.** `sheet` runs `upgrade` and `derive` from
  `apps/web/src/builder/character.ts`, so Evasion, thresholds, maxima, weapon damage and the loadout
  match the site exactly. That file and its `data.ts` are plain TypeScript over the reference JSON, so
  the Worker bundles them; if they ever need the browser, move them to a package first. A body
  `derive` can't read falls back to a short card instead of an error.
- **Card layout (2026-12 design pass).** Every card is: `## Name`, one `-#` line saying what it is,
  its numbers in bold labels, a separator, the body, a separator, the fine print, then buttons.
  No kicker line above the name; dice faces are inline-code chips; tracks are drawn as on the sheet
  (`■□` for Hit Points, Stress and Armor Slots, `◆◇` for Hope and Fear).
