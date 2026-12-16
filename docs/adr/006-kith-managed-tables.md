# ADR-006: A live table can be run on Kith

## Decision

Jrvs, 2026-12-15 ("Link and panel first", for Kith's managed tables): a campaign's live table
links to a table run on [Kith](https://kith.town), the campaign hub, and shows it. Each site keeps
its own seats.

- **The link.** A live table names at most one Kith table, by its campaign id
  (`live_tables.kith_campaign_id`, `migrations/0008_kith_tables.sql`). The GM pastes the table's
  kith.town address under the invite (`campaigns/KithTable.tsx`, `PUT /api/tables/<id>/kith/`)
  and clears it to unlink. The Worker asks Kith, through the `KITH` service binding (KithGateway,
  as the GM's Discord id), that the GM runs that table before it keeps the link.
- **What it shows.** The GM and every seated player see Kith's panel (`st-managed-panel`): the
  table's name linking to it on Kith, when it next plays, and how many said in, maybe and out. A
  player with a seat at the Kith table answers that session (`PUT /api/tables/<id>/kith/answer/`),
  which Kith keeps as their own answer. An unlinked table shows its GM Kith's invitation
  (`st-managed-by`). Under it, the last few played sessions show with the recaps written on Kith
  (`ManagedTable.recent`, for those at the table).
- **The channel.** When the GM reads or links a Kith table they run and Kith names its Discord
  channel (`ManagedTable.channel`), that channel is bound to the live table's campaign, the same
  `discord_channels` row `/duality bind` writes, so rolls there give the campaign Fear with no
  second step (`bindKithChannel`, `src/server/kith.ts`). Unlinking leaves the binding; `/duality
  unbind` clears it. Unlinked tables bind by hand as before.
- **The character.** A seated player's character at a linked table goes on their own seat on
  the Kith roster (`PUT /api/tables/<id>/kith/character/`, sent when they assign it or rename
  it): its name as saved to their account, and its sheet's address (`/build/c/<id>/`) unless
  they made the sheet private. Kith keeps it as the player's own character; Kith refusing or away
  changes nothing here.
- **Made on Kith.** A GM who makes a table on Kith and picks Daggerheart may have it made here
  too: Kith calls the `KithSite` entrypoint (`src/worker.ts`, by a service binding, which only a
  Worker on this Cloudflare account can make; its props name it `{ caller: "kith" }`), which finds or
  makes the GM's account by Discord id (or claims one made ahead for their username), a campaign named for the Kith table and its live table,
  already linked (`src/server/kithSite.ts`), and answers the campaign's address. Asking again for
  the same Kith table answers the same campaign. A GM can still make a campaign here alone.
- **Brought onto Kith.** Kith keeps a table for every campaign made here before it (its back-port),
  in the GM's own circle, and links nothing until they first sign in to Kith. Then it calls
  `KithSite.adopt` once with the campaign (`src/server/kithSite.ts`), and keeps the answer: if it
  is still theirs, not deleted (one kept only on their device counts) and has a live table, that
  table is linked to the Kith table and its address answered. What is linked here decides: a table
  linked to another Kith table keeps it, as does a Kith table another of their tables holds, and
  Kith is told why. A table already linked to that Kith table answers as linked, so a call cut off finishes.
- **Kith is optional.** The seats, invites, Fear, countdowns and characters stay this site's.
  Kith keeps only its own schedule and answers, and writes a live table only to seat a player (below).
  Unbound, unreachable or answering nothing, Kith's panel is left out and the table plays on as
  before (`kithtown/client`'s `managedTable` answers null).
- **Seated from Kith (Dec 2026, one invite path).** A player who joins the Kith table is seated here
  too: Kith asks `KithSite.seated` who runs the linked table here (the GM whose linked table was made last), checks that GM runs the Kith
  table, then calls `KithSite.seat` with that `gm`, which seats them on that GM's linked table as
  its own invite would (account found or made by Discord id; idempotent; that GM's linked table
  made first, as `provision` answers; refused when full, or when the GM took them off here: `seat_removals`, cleared when
  the table's own invite brings them back). The table's seats stay the ones written here, and a GM
  who never uses Kith manages everything here as before. The other way round, a player who joins
  by the GM's invite here is seated at the linked Kith table too (`client.seat`, best effort: Kith
  down or refusing never undoes the seat here; an account with no Discord is not sent).
