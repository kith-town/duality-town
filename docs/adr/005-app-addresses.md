# ADR-005: Real addresses for the Builder and Campaigns, and every page previews

## Decision

The Builder and Campaigns route on paths, not `#`: a sheet is `/build/c/<id>/`, level up
`/build/c/<id>/level/`, a campaign `/campaigns/g/<id>/`, a player's table `/campaigns/t/<table>/`,
an invite `/campaigns/join/<invite>/` (the full lists are in each app's `store.ts`). The address
in the bar is the link to paste. There are no separate share links.

- **The Worker answers every address inside an app with that app's one page**
  (`src/server/appPage.ts`, ahead of Astro in `src/worker.ts`), fetched from the static assets, and
  rewrites its title, description and preview image for what the address names. A chat app reads
  the preview without running scripts, and never sees what follows `#`, which is why the routes
  had to move.
- **A sheet's address is readable by anyone** once the character is saved to an account
  (`/api/sheets/<id>`, `src/server/sheets.ts`), without the player's notes, read-only
  (`builder/Shared.tsx`), unless the player ticks Private (`Character.private`, in the body, so it
  syncs like any edit and works signed out). The owner's browser holds the character and opens
  it to edit. Character ids are per account, so when two accounts hold the same id the newest
  save is read.
- **A campaign is named only once its GM opened a table** for it (`live_tables`): its name, its
  GM and how many play, the same facts the invite already gave. A campaign that never had a table
  stays its GM's alone and previews as Campaigns.
- **In-app navigation stays in the page** (`src/lib/router.ts`): links into the same app push the
  address. An old `#/…` address is rewritten to its path on load, and `/join/<invite>/` redirects to
  `/campaigns/join/<invite>/`. The older `/build/s/<token>/` share links are gone: none was left.
- **Every page has its own preview image, drawn at build** (`src/og/`): site pages by path
  (`pageOgPath`), lists, edition diffs, one per class for characters without artwork, one for
  campaigns, one for invites. A character with uploaded artwork previews with it. Images are
  still never drawn in the Worker (ADR-004).
- Offline, the service worker answers an app address it has not seen with the app's shell.

Supersedes ADR-004's invite link at `/join/<invite>/` and its `/campaigns/#/…` addresses.
