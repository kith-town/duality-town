# ADR-004: The live table, a Durable Object room per campaign

## Decision

A GM opens a live table for one of their campaigns and shares an invite link
(`/campaigns/#/join/<invite>`). Players sign in with Discord, take a seat and bring a character
from the Builder. Everyone sees the party, Fear and countdowns change as they happen. This is
PLAN.md's Phase 4, built the way salvageunion.io builds its Game rooms (SU-SRD ADR-064), cut down:

- **One SQLite Durable Object per table** (`TableRoom`, `src/server/table/durable.ts`), named by
  the table's id and reached through `exports` from `cloudflare:workers` (`cloudflare.config.ts`), as SU's
  rooms are. Sockets use hibernation, and a `ping` is answered by the room's auto-response, so an
  idle table costs nothing. The rules are `TableLogic` (`room.ts`), plain TypeScript over a small
  SQL interface, tested on `bun:sqlite`.
- **D1 says who may connect** (`migrations/0004_live_tables.sql`): `live_tables` (one per GM and
  campaign, with its invite) and `table_seats`. The Worker checks the session and the seat, then
  forwards the socket with the account in a header it always overwrites; the room trusts that and
  enforces roles itself. Sockets are served in `src/worker.ts`, ahead of Astro, so the room's `101`
  reaches the browser untouched; the REST doors (`/api/tables/`, `src/server/tables.ts`) are an
  Astro endpoint like every other route.
- **The room holds only what the table shares now:** the campaign's name, Fear, the countdowns and
  each player's character. The campaign (encounters, NPCs, notes) stays the GM's, local-first as
  before; `GmSync` sends name, Fear and countdowns after every change, and folds seats into the
  party as members with a `seat`, so encounter maths uses the real levels. A player assigns one of
  their own characters to the campaign, on joining or later; the room keeps the assignment, so it
  holds on every device (the view runs the Builder's account sync to find the character there). The
  character stays theirs in the Builder, the one place it is marked (Jrvs, December 2026: the campaign
  only links to it); every change is sent to the room, with the player's notes left out. Deleting the
  character takes it out of the room, and its player keeps their seat (`dropFromTables`).
- **The whole table is one snapshot.** Every change answers every socket with the table as that
  account sees it. A table is a GM and up to twelve players, a few kilobytes; a diff protocol would
  buy nothing.
- **Membership lasts.** Inviting players is part of the campaign: "Invite players" under the
  Party makes the table and its link. A player stays a member, listed under "Campaigns you play in",
  until they leave or the GM removes them; a new link stops the old one without removing anyone.
  The GM has no "close" button: the room is wiped (`deleteAll`) only when the campaign is deleted,
  or its GM's account is with no player to take it. Deleting an account hands each table it runs to
  whoever has sat there longest (Jrvs, Dec 27) and takes its seats (`giveUpTables`, before
  `forgetAccount`).

- **The invite link is a path, `/join/<invite>/`** (`src/server/invitePage.ts`), not the app's
  `#/join/<invite>`: a chat app never sees what follows `#`. The Worker writes the campaign's name
  and the GM's display name into the page's title and Open Graph tags, so Discord's preview names
  the campaign, and sends a browser on to `/campaigns/#/join/<invite>`. Nothing else of the
  campaign is shown, and an invite that is not valid says only that. The preview image
  (`/og/invite.png`) is drawn once at build, like every other: images are never drawn in the
  Worker, so it says "Join the campaign" without the name.
  Superseded by [ADR-005](005-app-addresses.md): the app now has real addresses, the invite is
  `/campaigns/join/<invite>/` and `/join/<invite>/` redirects there.

- **Everyone in the campaign reads every sheet; its owner and the GM change it**
  (`src/campaigns/SeatSheet.tsx`). A party card opens the character's full sheet from the room's
  copy (`#/g/<id>/pc/<account>` for the GM, `#/t/<table>/pc/<account>` for a player), drawn by the
  Builder's `Sheet` in its read-only mode, the same one a shared link uses. Notes never reach the
  room, so nobody else sees them.
- **The GM edits a player's sheet directly** (Jrvs, January 2027; before that they could only
  suggest). "GM edit" on a seated character's sheet opens its marks, gold, items, cards and story to
  the GM. An edit is saved to the player's own character in D1, not to the room
  (`src/server/gmSheets.ts`, `handleGmEdit` of `kithtown/saving/d1`), which then shows the newer
  copy; the player's pages take it from the account. Each edit stays in the sheet's Log as a GM
  edit, which the player can undo there, and their sheet says what changed while they were away.
  Levels, death moves, the build, artwork and sharing stay the player's, and so do rolls and rests
  but for the next point, and their private
  notes are never sent to the GM. The room's `suggestions` and `answers` tables stay, unwritten.
- **While a player is out, the GM rolls and rests for them** (Jrvs, January 2027;
  `src/server/absence.ts`, `campaigns/absence.ts`). Out is whoever said Out on Kith.town to the
  session being played, from an hour before it until three hours after its end; with none on its
  calendar nobody is out. In a campaign that isn't on Kith.town the GM marks them "Out today", which
  the room keeps for twelve hours. The Worker checks it on every roll, which goes by HTTP and not
  the GM's socket, and the room keeps it with the GM as who rolled and the player as the seat. A rest
  is a GM edit like any other, so there only the page knows the difference.
- **Rolls on a seated character's sheet show to the whole table** (`campaigns/RollFeed.tsx`), kept
  in the room (`MAX_ROLLS`) with who rolled, so an old session's are still there. The snapshot has
  the newest thirty and `GET /api/tables/<id>/rolls/` the older ones, a page at a time; names are as
  they are now. A roll with Fear does not raise the
  Fear by itself: the GM adds it with one press (Jrvs, December 2026), once, whichever device, until
  the next session starts.

## Licence

Play inside a private group is not Sharing (DPCGL §1.8). Nothing here publishes content; the room
carries only the players' characters: SRD-derived, with any homebrew gear the player wrote for that
group. A sheet read by its public address shows that gear's numbers, not its name or rules text.

## Not done

- **No `previews` block** yet: Previews are off for this Worker (docs/ops/deploys.md). Add it
  before turning Previews on. Rooms are backed up to R2 each night (`dh-archive`,
  `src/server/table/backup.ts`); a restore loads a dump with the kit's `loadRoom` and is not
  wired to a route yet.
- **Cross-device edits for a player** go through the Builder's account sync, which merges on
  sign-in only; the table follows whichever browser has the table open.
