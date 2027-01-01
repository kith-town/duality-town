# Undo: a bad deploy, lost data, a broken live table

One page for a bad day. Commands run from `apps/web`, with production's credentials
([secrets.md](secrets.md)):

```bash
cd apps/web
alias prod='op run --env-file=../../ops/production.op.env -- bunx wrangler'
```

## A bad deploy: roll back the Worker

```bash
prod deployments list --name duality-town
prod rollback <version-id> --name duality-town   # no id: the version before
```

The bot is `--name duality-discord-bot`. Code and pages go back at once; **data does not**: D1,
the tables' rooms and R2 stay as they are
([Cloudflare: rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)).

- **Then revert on `main`.** A green CI puts the revert on staging only: once it is there, run
  Deploy by hand (`gh workflow run deploy.yml --ref main`) to ship it over the rollback.
- **Migrations stay applied.** Older code runs on the newer database. That holds while migrations
  only add; one that drops or renames says so in a `-- contract:` line. Never roll back past it.
- **Never past a change to `exports` in `cloudflare.config.ts`** (a room class made, renamed or
  deleted): Cloudflare refuses it.
- Cloudflare offers the 100 latest versions, and may delete those older than 30 days.

## Lost or damaged data: rewind D1

`dh-shared` holds accounts, sessions, saved characters and campaigns, share links and who sits at
which live table. D1's Time Travel returns the **whole** database to any minute of the last 30
days
([Cloudflare: Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)).
It cannot return one person's rows, and everything anyone saved since that minute is lost from it.

```bash
prod d1 export dh-shared --remote --output ~/dh-shared-before.sql   # keep what is there now
ids() { prod d1 execute dh-shared --remote --json --command "select account_id from accounts" | jq -r '.[0].results[].account_id' | sort; }
ids > ~/accounts-before.txt                                         # who has an account now
prod d1 time-travel info dh-shared --timestamp=2026-12-22T09:00:00Z # is that minute in reach?
prod d1 time-travel restore dh-shared --timestamp=2026-12-22T09:00:00Z
```

The restore prints the bookmark of the moment before it: **write it down**.
`restore dh-shared --bookmark=<it>` undoes the restore. The export holds everyone's private data:
delete it and the list of accounts when done.

For **one person's** character or campaign, look first at its kept versions, which need no rewind:
`saved_versions` holds up to ten overwritten ones each, taken at most every ten minutes, or every
minute when a save made it much shorter (`migrations/0016_saved_versions.sql`). Deleting the
character or campaign deletes them. Find the one to put back, and check it with its owner:

```bash
prod d1 execute dh-shared --remote --command "select seq, datetime(kept_at / 1000, 'unixepoch') as overwritten, length(body) as size from saved_versions where account_id = '<account>' and kind = 'character' and item_id = '<id>' order by seq desc"
```

Save the `body` you replace first: it may not be kept in its turn. Then write the version back. It
keeps today's artwork (an old picture's file is gone), the campaign it plays in and whether the
sheet is private, and it is stamped later than the copy it replaces, so every device takes it. A `seq` that isn't this
character's is refused. For a campaign, use `campaigns` and `kind = 'campaign'`.

```bash
prod d1 execute dh-shared --remote --command "update characters as c set updated_at = max(unixepoch() * 1000, c.updated_at + 1), body = (select json_patch(json_remove(v.body, '$.portrait', '$.campaign'), json_object('updatedAt', max(unixepoch() * 1000, c.updated_at + 1), 'private', json(c.body -> '$.private'), 'portrait', json(c.body -> '$.portrait'), 'campaign', json(c.body -> '$.campaign'))) from saved_versions v where v.seq = <seq> and v.account_id = c.account_id and v.kind = 'character' and v.item_id = c.id) where c.account_id = '<account>' and c.id = '<id>' and c.deleted_at is null"
```

`saved_ops` holds their latest edits (since January 2027), with what each one replaced in `before`:
read it to see what changed and when. It too goes when the character or campaign is deleted.

When it has none that helps, rewind, copy their row out
(`prod d1 execute dh-shared --remote --command "select …"`), go forward again with the bookmark,
then write the row back with `deleted_at` null and an `updated_at` of now, in the row and in its
`body`. What others save between the two restores is lost, so do it at a quiet hour.

After a rewind that stays, do these at once:

- **Accounts deleted since that minute are back**, with all they saved.
  `ids | comm -13 ~/accounts-before.txt -` lists them. Delete each again; its characters, campaigns, shares and
  tables go with it:
  `prod d1 execute dh-shared --remote --command "delete from accounts where account_id in ('<id>')"`.
- **Sessions ended since are back**, so a browser that signed out, or was signed out, could be let
  in again. End them all: `prod d1 execute dh-shared --remote --command "delete from sessions"`.
  Everyone signs in again; each browser keeps its copy for that.
- **Sheets made private since are open again, and invites replaced since work again.** In the
  export, find the characters whose `body` has `private` on and set it on their rows again, with
  `json_set`. Then give every table a new invite; each GM sends theirs out again:
  `prod d1 execute dh-shared --remote --command "update live_tables set invite = lower(hex(randomblob(16)))"`.
- **Players who left a campaign since, or whom its GM removed, are back in it**, and the page hangs
  for one whose seat its room no longer has. For each table in the export's `live_tables`, list the
  `table_seats` rows here that the export lacks, and delete those of players who did leave or were
  removed (`kith_players_off` in the export names those, by table and by Kith.town's name for them; ask the GM about the rest). Not when lost
  seats are what the rewind was for. Put back the export's `kith_players_off` rows the database lacks.

Then:

- Characters, campaigns and share links deleted since are back too. Only their owners know which:
  tell them to delete those again.
- A character or campaign made since comes back when its owner's browser next opens the Builder or
  Campaigns. A **change** to an older one does not: that browser still shows it and says it is saved,
  but the account has the old copy, and the next edit mixes the two. Tell owners to download a
  backup before they edit, or write the newer rows back from the export as for one person above.
- Someone who first signed in after that minute has no account. Signing in makes a new one, and
  their browser then drops its copy, as another account's. Put their `accounts` row back first,
  from the export.
- A rewind past a migration takes its tables away. Run
  `op run --env-file=../../ops/production.op.env -- bunx cf d1 migrations apply b6bfe2cb-33d9-41d1-af14-d43c92292a4c --dir migrations`.
- Pictures are in R2 (`dh-portraits`), which has no rewind: a deleted character's picture stays
  gone.

## A broken live table: its room

A room holds the campaign's name, Fear, countdowns, rules and the characters brought to it. The
GM's campaign and the players' characters are in D1 and are not touched.

**What there is:** each night at 07:00 UTC every table in `live_tables` is dumped to the private
bucket `dh-archive`, as `rooms/<YYYY-MM-DD>/table/<table id>.json`, with a `manifest.json` that
names any that failed (`src/server/table/backup.ts`). Each day's files are deleted after 30 days.

The token behind `prod` may not read R2 ([secrets.md](secrets.md) lists what it can do). If these
are refused, download the same files from the Cloudflare dashboard (R2, `dh-archive`).

```bash
prod r2 object get dh-archive/rooms/2026-12-22/manifest.json --remote --file=manifest.json
prod r2 object get "dh-archive/rooms/2026-12-22/table/<table id>.json" --remote --file=table.json
```

**What it can't do yet:** nothing puts a dump back. The kit's `loadRoom` does it, but no route or
command here calls it ([ADR-004](../adr/004-live-table.md), Not done), so a restore is a code
change and a deploy. `loadRoom` also refuses a dump from before a change to the room's tables
(`MIGRATIONS` in `src/server/table/room.ts`). The same goes for Cloudflare's own 30-day recovery of
a room: it is a call from inside the room, and nothing makes it.

**So today,** read the dump for what was lost and set it by hand: the GM sets Fear and countdowns
in the campaign, which sends them to the room, and each player assigns their character again.
