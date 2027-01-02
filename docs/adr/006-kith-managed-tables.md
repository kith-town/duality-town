# ADR-006: A live table can be run on Kith

## Decision

Jrvs, 2026-12-15 ("Link and panel first", for Kith's managed tables): a campaign's live table
links to a table run on [Kith](https://kith.town), the campaign hub, and shows it. Each site keeps
its own seats.

- **The link.** A live table names at most one Kith campaign (`kith_campaigns.kith_campaign_id`). It is
  made on its own (Jrvs, Dec 16: no paste or transfer step) when a GM starts, names or opens a
  campaign (`kithCampaigns` in the kit's `kithtown/kith/worker`, given this site's half by `src/server/kithTables.ts`): the Worker tells Kith what this site has of it, its
  page, how many it seats and its players, and Kith seats whoever it lacks and answers the first copy
  (below). A GM who has never signed in to Kith is asked for once (`asked_id`); Kith asks
  this site to link the campaign (`KithSite.link`) when they do. The GM can't take a campaign off
  Kith.town (Jrvs, Dec 16: every campaign is kept there); nor can they hide its tab from the
  players (Jrvs, Dec 24).
- **One way (Jrvs, 2026-12-24).** Kith.town keeps who runs a linked campaign, who plays in it, its
  name, its invite and its Discord channel, and this site a whole copy with a number (`kith_campaigns`,
  `migrations/0028_kith_campaigns.sql`; the tables it replaced are still there, unread). The kit takes copies in one way: a
  higher number replaces a lower one, any other is let go. The copy is stored, then settled on the
  rows and the room, and again if that was cut off; Kith sends it until it is answered.
  `kithCampaigns` is the one way out too: joining, leaving, removing, renaming, a
  new invite and deleting are asked of Kith first, and change here only by the copy it answers. **While
  Kith can't be reached they wait, and whoever asked is told so** (Jrvs, Dec 24, two cards); playing,
  sheets, notes and the X-Card carry on. Each night the kit's `checkKithCopies` compares
  every copy with Kith's, puts right what differs and reports it as an error.
- **Not on a copy.** A player with no account here is shown to the GM as waiting, and gets their seat
  when they first sign in. A seat of an account Kith can have no name for (one made ahead for
  somebody) stays as it is.
- **Ended there**, a campaign's roster on Kith is its record: a player leaves, or is taken off, here
  alone (`kith_players_off`), and no later copy seats them again.
- **A new GM.** A copy that names another GM hands the campaign to them here: its saved body, versions,
  roll channels and settings move in the same write (trigger `live_tables_handed_on`), and the old GM
  is a player if the copy says so. The GM does it on Kith.town, or here with "Hand over campaign" on
  Overview (`campaigns/HandOver.tsx`, the kit's `<st-hand-over>`; Jrvs, 2026-12-28).
- **What it shows.** The last tab of a campaign's page, Kith.town, holds all that is done through
  Kith (Jrvs, 2026-12-23), for the GM and every seated player: the kit's campaign card
  (`<st-campaign-card variant="member">`, the same on every site, `campaigns/KithTab.tsx`) with the
  next session and who is coming, their answer, the Discord channel, what is coming up and the
  last recap, and a "Powered by Kith.town" link. A dot on the tab says the next session still wants
  the reader's answer; the dark half and the other tabs repeat nothing of the card. A player with a
  seat at the Kith table answers that session through it (`PUT /api/tables/<id>/kith/answer/`), which Kith keeps as their own
  answer.
- **The stop sign**, which this site calls the X-Card (Jrvs, 2026-12-22). Kith.town runs it for every site, through the kit (`kithtown/kith/worker`,
  `kithtown/ui/stop-sign`): the red button at the lower left of every page of the campaign and of
  each character in it (`src/table/stop.tsx`). A press here is sent to Kith (`src/server/stop.ts`),
  which posts it in Discord, tells the GM, and tells each site the campaign is on
  (`KithSite.stopped`); a press on Kith, or on another site, comes up here
  the same way. The room keeps a copy, so every open screen shows the pause at once, and it still
  works for an unlinked table or with Kith away, when this site's bot posts it. Whoever pressed it,
  or the GM, resumes play, on any of them. Only the GM learns who pressed it.
- **The Safety tab.** The kit's `<st-safety>` (`campaigns/Safety.tsx`), for the GM and every
  player: what the X-Card does, the campaign's lines and veils, its codes of conduct and, for a
  player, a suggestion box. Kith keeps all of it and this site keeps nothing
  (`/api/tables/<id>/kith/safety/`). Never log a change: nobody, the GM included, is told who
  added a line. Codes of conduct are written on Kith.
- **The Wiki tab.** The kit's `<st-wiki>` (`campaigns/Wiki.tsx`), for the GM and every player.
  Kith keeps the pages and says who may write, hide and delete; this site only finds who asks
  and that they are at the table (`/api/tables/<id>/kith/wiki/`). "Add to wiki" on one of the
  GM's NPCs begins a hidden page from it; the NPC itself stays this site's.
- **The channel.** The Discord channel a copy names is bound to the campaign for Kith.town's news
  (`discord_channels.kith_table`), beside any other campaign that has it (Jrvs, Dec 31). The channel its GM
  picks here for dice rolls is this site's own (Jrvs, Dec 24), and no copy sets or clears it.
- **The character.** A seated player's character at a linked table goes on their own seat on
  the Kith roster: its name, and its sheet's address (`/build/c/<id>/`) unless they made the sheet
  private. Kith asks for it each time it shows it (`KithSite.characters`), and is
  never given an empty list for "can't say". Nothing here tells Kith of a change.
- **After a session.** The GM's "Start session" begins a sitting, which the room follows by its rolls,
  Fear, countdowns and the marks on its sheets (`src/server/table/sitting.ts`). Two quiet hours end
  it. If a player played and it ran half an hour, the room's alarm tells Kith.town when it was and
  who was there, never what was rolled, and again each hour while Kith.town is away. A campaign
  linked later has those of the last two weeks told. Kith.town writes the session down, and
  Overview shows `table.after` from it (the kit's `<st-after-session>`, `campaigns/AfterSession.tsx`):
  the GM's recap to write and next date to pick, or a line for its players.
- **On their own.** The kit's `<st-next-step>` leads the Overview of a campaign with nobody in it but
  its GM with the invite link (`InviteFirst` in `campaigns/Invite.tsx`), and a player's finished
  character, while they are in no campaign, with the ways into one (`builder/NextStep.tsx`).
- **What waits on them.** The header counts what is in the reader's Kith.town Inbox and which of their
  characters a GM edited since they last looked (the kit's `<st-waiting>`, `components/SignIn.astro`, from
  `GET /api/tables/waiting/`; `src/server/gmEdited.ts`). Kith away, only the edits are counted.
- **Playing again.** A GM makes the next campaign from a concluded one on Kith.town, and its players say
  yes there. Its Overview offers a player the character they had in the one before (`follows` of its
  Kith side, `campaigns/TableView.tsx`).
- **Made on Kith.** A GM who makes a table on Kith and picks Daggerheart may have it made here
  too: Kith calls `KithSite.link` (`src/worker.ts`, by a service binding, which only a
  Worker on this Cloudflare account can make; its props name it `{ caller: "kith" }`), and it finds or
  makes the GM's account by Discord id (or claims one made ahead for their username), a campaign named for the Kith table and its live table,
  already linked (`src/server/kithTables.ts`), and answers the campaign's address. Asking again for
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
  again under the same id (`kith_starts`). A start whose answer got lost is answered with what it made.
- **Linked by Kith.** For a campaign started on Kith.town, one its GM ran here before they first signed
  in there, or one linked before copies, Kith calls `KithSite.link`: the campaign it names is linked if
  it is still that GM's, not deleted and has a live table; with none named, the one linked already
  answers, or one is made. What is linked here decides: a table linked to another Kith campaign keeps
  it, and Kith is told why.
- **Hidden with Kith.** A Kith.town account its owner deletes is switched off, and the campaigns
  only they run are hidden there and here until they sign in to Kith.town again (Jrvs, Dec 22: "The
  game sites lose their campaigns, but none of the individual accounts"). A copy says so
  (`shown`), and this site keeps the Kith table's id in `kith_away`
  (`migrations/0015_kith_away.sql`, `src/server/kithAway.ts`). Every door treats its live tables as
  not there, everybody at one is sent away, the bot leaves its channel alone (one bound to another
  campaign meanwhile stays with that one), and the GM's list says
  how to bring it back. Nothing is written over or erased: characters stay their players', in the Builder.
- **Deleted here.** A linked campaign comes off Kith first, which drops its own if it never met, or asks
  its GM there whether to conclude it. Deleting an account hands each campaign it runs to its
  longest-seated player on Kith first, and does the same only for one nobody can take (`giveUpTables`).
- **The name is Kith's.** Kith.town holds what is the campaign's, this site what is the game's (Jrvs,
  Dec 22). The GM renames a linked campaign with its own field and button (`PUT /api/tables/<id>/name/`);
  saving the campaign never does. One that isn't linked is named in its GM's saved copy, as before.
- **An unlinked campaign is this site's own.** Its seats, invite and name change here, and Kith is never
  asked. Fear, countdowns and characters are this site's always.
