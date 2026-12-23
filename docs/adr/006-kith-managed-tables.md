# ADR-006: A live table can be run on Kith

## Decision

Jrvs, 2026-12-15 ("Link and panel first", for Kith's managed tables): a campaign's live table
links to a table run on [Kith](https://kith.town), the campaign hub, and shows it. Each site keeps
its own seats.

- **The link.** A live table names at most one Kith table, by its campaign id
  (`live_tables.kith_campaign_id`, `migrations/0008_kith_tables.sql`). It is made on its own
  (Jrvs, Dec 16: no paste or transfer step): when a GM opens a table not on Kith yet (Invite
  players, Reconnect; until Kith answers once, `kith_asked_id`), the Worker asks Kith for its side
  after the answer (a table already here when this landed is never asked: the back-port has it;
  `setUpOnKith`, `src/server/kith.ts`, Kith's
  `POST /v1/site-campaigns` as the GM; tried twice, retrying 5xx, 408 and 429, skipped once the
  table is gone, linked or taken off). Kith keeps a hidden table for the campaign in the GM's own
  circle and links it back (`KithSite.adopt`, below) at once if they use Kith, else when they
  first sign in there. The GM can't take a table off Kith.town (Jrvs, Dec 16: every campaign
  is kept there); they can only hide its tab from the players here and show it again (`PUT
  /api/tables/<id>/kith/hide/` `{ hidden }`, a `kith_hidden` row by GM and campaign,
  `migrations/0014_kith_hidden.sql`). Tables taken off before (`PUT /api/tables/<id>/kith/`
  `{ link: null, off: true }`, now refused), linked or not yet, keep a
  `kith_off` row (`migrations/0012_kith_off.sql`, by GM and campaign, so a table made again stays
  off) then refuses `adopt`, `provision` for the Kith
  table it had, and a hand link. A blank link alone, from a page open from before, only unlinks: while that table stands it
  is not asked onto Kith again, though Kith may still link it when the GM first signs in there
  (only taking it off keeps it off).
- **What it shows.** The last tab of a campaign's page, Kith.town, holds all that is done through
  Kith (Jrvs, 2026-12-23), for the GM and every seated player: the kit's campaign card
  (`<st-campaign-card variant="member">`, the same on every site, `campaigns/KithTab.tsx`) with the
  next session and who is coming, their answer, the Discord channel, what is coming up and the
  last recap, and a "Powered by Kith.town" link. A dot on the tab says the next session still wants
  the reader's answer; the dark half and the other tabs repeat nothing of the card. A player with a
  seat at the Kith table answers that session through it (`PUT /api/tables/<id>/kith/answer/`), which Kith keeps as their own
  answer.
- **The stop sign**, which this site calls the X Card (Jrvs, 2026-12-22). Kith.town runs it for every site, through the kit (`kithtown/kith/worker`,
  `kithtown/ui/stop-sign`): the red button at the lower left of every page of the campaign and of
  each character in it (`src/table/stop.tsx`). A press here is sent to Kith (`src/server/stop.ts`),
  which posts it in Discord, tells the GM, and tells each site the campaign is on
  (`KithSite.linked`, then `KithSite.stopped`); a press on Kith, or on another site, comes up here
  the same way. The room keeps a copy, so every open screen shows the pause at once, and it still
  works for an unlinked table or with Kith away, when this site's bot posts it. Whoever pressed it,
  or the GM, resumes play, on any of them. Only the GM learns who pressed it.
- **The Safety tab.** The kit's `<st-safety>` (`campaigns/Safety.tsx`), for the GM and every
  player: what the X Card does, the campaign's lines and veils, its codes of conduct and, for a
  player, a suggestion box. Kith keeps all of it and this site keeps nothing
  (`/api/tables/<id>/kith/safety/`). Never log a change: nobody, the GM included, is told who
  added a line. Codes of conduct are written on Kith.
- **The channel.** When the GM reads or links a Kith table they run and Kith names its Discord
  channel (`ManagedTable.channel`), that channel is bound to the live table's campaign, the same
  `discord_channels` row `/duality bind` writes, so rolls there give the campaign Fear with no
  second step (`bindKithChannel`, `src/server/kith.ts`). Unlinking leaves the binding; `/duality
  unbind` clears it. Unlinked tables bind by hand as before.
- **The character.** A seated player's character at a linked table goes on their own seat on
  the Kith roster: its name, and its sheet's address (`/build/c/<id>/`) unless they made the sheet
  private. The table's room says it as it changes there (`src/server/kithCharacter.ts`): brought,
  renamed, shared or not, and off again once they play none or delete it. Opening the campaign's
  page has the room say it again (`PUT /api/tables/<id>/kith/character/`), for one that missed.
  Kith keeps it as the player's own character; Kith refusing or away changes nothing here.
- **Made on Kith.** A GM who makes a table on Kith and picks Daggerheart may have it made here
  too: Kith calls the `KithSite` entrypoint (`src/worker.ts`, by a service binding, which only a
  Worker on this Cloudflare account can make; its props name it `{ caller: "kith" }`), which finds or
  makes the GM's account by Discord id (or claims one made ahead for their username), a campaign named for the Kith table and its live table,
  already linked (`src/server/kithSite.ts`), and answers the campaign's address. Asking again for
  the same Kith table answers the same campaign.
- **Started here.** Campaigns are kept on Kith.town, so a GM links their account to it, once, before
  they start one here, and none starts while Kith isn't answering (Jrvs, Dec 22: "require for new
  campaigns, backfill for existing ones"; "ask them to wait"). The Campaigns page asks with the kit's
  `<st-link-dialog>` (`campaigns/useStartCampaign.ts`); `src/server/kithStart.ts` refuses the same for
  a start, for a new campaign a device saves or imports, and for one opened to players unsaved. One
  made before (`kith_required.since`, set by `migrations/0020_kith_linked.sql`) passes. A new campaign
  gets its live table at once, and its Kith side when it has a name; an imported one, when it is
  opened to players. A GM may pick a campaign they run on Kith that no game site has: Kith notes the
  pick under the new campaign's id before it is made, so one Kith won't take leaves nothing to undo,
  `adopt` has Kith ask again while it is being made, and a start that failed is offered and tried
  again under the same id (`kith_picks`). A start whose answer got lost is answered with what it made.
- **Brought onto Kith.** Kith keeps a table for every campaign made here before it (its back-port),
  in the GM's own circle, and links nothing until they first sign in to Kith. Then it calls
  `KithSite.adopt` once with the campaign (`src/server/kithSite.ts`), and keeps the answer: if it
  is still theirs, not deleted (one kept only on their device counts) and has a live table, that
  table is linked to the Kith table and its address answered. What is linked here decides: a table
  linked to another Kith table keeps it, as does a Kith table another of their tables holds, and
  Kith is told why. A table already linked to that Kith table answers as linked, so a call cut off finishes.
- **Hidden with Kith.** A Kith.town account its owner deletes is switched off, and the campaigns
  only they run are hidden there and here until they sign in to Kith.town again (Jrvs, Dec 22: "The
  game sites lose their campaigns, but none of the individual accounts"). Kith calls
  `KithSite.shown` until it is answered, and this site keeps the Kith table's id in `kith_away`
  (`migrations/0015_kith_away.sql`, `src/server/kithAway.ts`). Every door treats its live tables as
  not there, everybody at one is sent away, the bot leaves its channel alone (one bound to another
  campaign meanwhile stays with that one), and the GM's list says
  how to bring it back. Nothing is written over or erased: characters stay their players', in the Builder.
- **Deleted here.** Deleting a campaign tells Kith (`siteCampaignGone`), which drops its own if it
  never met, or asks its GM there whether to conclude it. A miss (tried twice) leaves it on Kith.
- **The name is Kith's.** Kith.town holds what is the campaign's, this site what is the game's
  (Jrvs, Dec 22), so the name players here see (`live_tables.name`: invites, previews, lists) is a
  copy. The GM still names a campaign here, in their own saved copy, online or not; after each save
  the Worker asks Kith first (`siteCampaignChanged`, `src/server/kithName.ts`) and the live table's
  row follows once Kith has taken it. Kith away or refusing leaves the row as it was, the new name
  waiting (`name_pending`, `migrations/0017_name_pending.sql`), and it is asked again at the next save or the next time the GM's campaigns are read. Renamed on Kith, it calls
  `KithSite.renamed` until it is answered: the GM's saved campaign, the open room and the row all take it.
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
- **Leaving is said once (Dec 2026).** A player who leaves here, or whom its GM removes here, comes off
  the Kith table and its other sites (`client.leave`, `src/server/kithSeats.ts`); what Kith has not
  heard waits in `seat_leaves`, told again hourly, and Kith can't seat them back meanwhile unless they
  followed an invite since. Leaving on Kith, or being taken off there, takes the seat here
  (`KithSite.unseat`), but never one taken here since. Opening the page here never puts back a player
  who left there; only an invite does.
