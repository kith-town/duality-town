# Architecture

What is true now. The roadmap is [PLAN.md](PLAN.md).

## Areas

- **Reference data** (`packages/daggerheart-reference`): one JSON file per SRD collection in
  `data/`, one zod schema per collection in `lib/schemas.ts`. `all(collection)` parses on read, so
  bad data fails the build and the `reference` gate, which also checks that every cross-reference
  (class to domain, subclass to class, card to domain) resolves. Rules text is Markdown.
  Collections: rules, domains, domain-cards, classes, subclasses, beastforms, ancestries,
  communities, transformations, weapons, armor, items, consumables, adversaries, environments.
- **Import** (`tools/srd-import`): a one-pass TypeScript normalizer (on MuPDF) from the SRD 2.0 PDF in
  `dh-rules`. After import the JSON is the source; re-run only for a new SRD edition. The
  Witherwild campaign frame is a rules page (`/rules/the-witherwild/`), since SRD 2.0 p.1 names it
  Public Game Content; its Wither tokens mechanic is also a campaign ruleset (below).
- **Campaign rulesets** (`apps/web/src/campaigns/rulesets.ts`): a campaign adopts the SRD's
  optional rulesets (Supplemental Campaign Mechanics pp.190-205, the Witherwild frame pp.184-189) whole or rule
  by rule, plus rules the GM writes. They travel through the live table to each assigned
  character (`Character.campaign`, `table/seat.ts`), whose sheet shows them (`builder/RulesPanel.tsx`).
- **Playtest** (`packages/daggerheart-reference/data/playtest/`): The Void's classes, subclasses and
  Blood cards, apart from the SRD's files. `all()`, the dataset API and the edition pages (`/2.0/…`)
  hold the SRD alone; `withPlaytest()` adds The Void's, and whatever shows an entry tags it Playtest
  (`isPlaytest`, by its `source.book`). When one reaches the SRD, its playtest entry goes.
- **SRD upkeep** (`packages/daggerheart-reference`): `data/errata.json` maps each official errata to
  the SRD entries it corrects and whether the SRD carries it (`lib/errata.ts`). The errata PDFs are
  not Public Game Content, so they are never quoted. Superseded
  editions are frozen in `data/editions/` by `edition:snapshot`; `lib/editions.ts` reads every
  edition alike and `lib/diff.ts` compares two, entity by entity and field by field. Both stay out
  of the package barrel (`daggerheart-reference/editions`, `/diff`) so snapshots never reach a
  client bundle. The site shows an errata mark on each corrected page (`ErrataNote.astro`), the
  changelog, titled Rules changes (site news is What’s new), at `/changelog/` and an edition diff at `/changelog/<from>-to-<to>/`.
- **Site** (`apps/web`): Astro 7 with React islands. Every reference page is pre-rendered at
  `/<srd version>/<collection>/<slug>/` (rules at `/<srd version>/rules/<slug>/`) from the same JSON
  the dataset API serves (`src/lib/srd.ts`); the unversioned `/<collection>/<slug>/` renders the
  latest SRD and is the main address: what the site links to, the versioned page's canonical while
  that SRD is the latest, and the one in the sitemap; each collection as
  versioned JSON and JSON Schema at `/api/v1/<srd version>/` ([spec](architecture/dataset-api.md)),
  the older unversioned `/api/<collection>.json`, and the ⌘K search index at `/search.json` (a React island
  loads it on first open). Output goes to `.cloudflare/output`
  (static assets and the Worker the Cloudflare adapter builds).
- **Link previews and embeds** (`apps/web/src/og`): every page has its own 1200×630 `og:image`:
  each reference page and rules section at `/og/<collection>/<slug>.png`, each list at
  `/og/list/<collection>.png`, each edition diff at `/og/changelog/<pair>.png`, and the site's own
  pages at `/og/page/<name>.png` (`PAGE_PREVIEWS`, picked from the path by `pageOgPath` in
  `Base.astro` unless a page passes its own). Every address inside the Builder and Campaigns is
  answered by the Worker with its app's page, its title, text and image rewritten for what it
  names (`server/appPage.ts`, ADR-005): a character's sheet (their uploaded artwork, else
  `/og/character/<class>.png`), a campaign with a table (`/og/campaign.png`), an invite
  (`/og/invite.png`). `astro dev` answers those addresses with the app's page as it is
  (`server/devAppPages.ts`). All images are drawn in the
  site's own style by the kit's renderer (`kithtown/astro/og`: Satori and resvg in Node) after the build (listed
  in `src/og/previews.ts`; the dev server draws them on request), never in the Worker. Every reference entry also has its full card
  (`components/SrdCard.astro`; domain cards keep `DomainCard`) on an iframe page at
  `/embed/<collection>/<slug>/` with an oEmbed file beside it; `/embed/*` is the only path another
  site may frame (`public/_headers`), and `public/embed.js` fits the iframe's height. No page offers
  the code to paste any more (Jrvs); these stay for the cards other sites already have.
- **Builder** (`apps/web/src/builder`, served at `/build/`): one React island (`client:only`) with
  views on real addresses ([ADR-005](adr/005-app-addresses.md), `lib/router.ts`): the roster
  (`/build/`), the builder (`/build/c/<id>/build/<step>/`), level up (`/build/c/<id>/level/`) and
  the sheet (`/build/c/<id>/`). Characters are saved in the browser's localStorage (`store.ts`)
  and, signed in, in the account (`sync.ts`, below). A new one is only the tab's until something is
  chosen or written on it (`draftWith`), so looking at the builder leaves nothing in the list. A character stores only choices and table state. `character.ts` derives
  Evasion, thresholds, slots and the rest from the SRD data, keeps the parts of each sum for the
  tooltip, and is the only place a rule is written. Levels are a list of level-ups (`leveling.ts` checks a draft and appends it); multiclassing is an
  advancement from level 5 (`multiclassOf`), a level can exchange one held card (`LevelUp.exchange`,
  `ownedCards`), and the two cards that change the sheet when taken, Vitality and Master of the
  Craft, keep their choices in `Character.cardChoices` and stay in the vault. What any other feature has a
  player choose is in `featurePicks.ts`, read from its text and kept under its name: for good in
  `Character.picks` (Elementalist), until it ends in `play.picks` (Mutagens), a hybrid beastform's
  parts in `play.hybrid` (`wilds.ts`). The Builder's pages
  and the sheet draw what a character holds as one block (`Block.tsx`; `PrintCard.tsx` for paper), tinted with
  its domain's or class's colour. The symbols (`marks.tsx`) give each resource one shape: Hope a diamond, a Hit Point a rounded square, Stress a slanted
  box, an Armor Slot a shield, gold a coin. Each part has its own styles in
  `builder/`: `roster.css`, `wizard.css`, `levelup.css`, `print.css` (the cards), `windows.css` (the windows
  and the dice tray), and the sheet's `sheet.css` and, on paper, `sheet-print.css`. `builder.css` holds the
  symbols' own styles and what the campaign pages still use.
  The sheet (`Sheet.tsx`) has two halves, like the site's own mark. The dark one (`DarkHalf.tsx`) holds what
  you mark: name and picture, Evasion and armor, the damage thresholds over the Hit Points, Stress, the
  conditions, Hope with the feature it pays for, and what the class counts (`ClassResource.tsx`). It is the
  same on every page, and stays in view while the light half scrolls; under 60rem it comes first, and
  `QuickBar.tsx` has its marks once it has scrolled away. The light one (`LightHalf.tsx`) holds what you do,
  a page at a time, each at its own address: Play (`PlayPane.tsx`: traits, Experiences, weapons, loadout and
  vault), Features (`FeaturesPane.tsx`), Gear (`GearPane.tsx`), Story (`StoryPane.tsx`), Log (`SheetLog.tsx`) and, in
  a campaign, Party. Nothing folds and nothing is boxed: a card or a feature is a tinted block (`Block.tsx`),
  and its small print (the sum behind a number, what sort of thing it is, its SRD page) waits in a note on
  its name (`Note.tsx`), which paper has in full. A feature that is only a number the sheet has counted is a
  name in one line (`numbersOnly`, `addsOnly` in `abilities.ts`).
  The sheet rolls its own dice (`Dice.tsx`, rules in `rolls.ts`): every roll starts from the
  floating Roll, in three steps. "What are you rolling?" lists the attacks, cards, traits and features
  that roll (`rollPicks.ts`; what each asks for is in `rollAsks.ts`); a weapon's Attack and a card's Cast
  or Use, the only roll buttons on the sheet itself, skip to the second. That one (`RollSteps.tsx`) takes
  what changes the roll (an Experience for a Hope, advantage, another modifier) and says what it spends;
  the third gives the result, with an Undo for its marks. It rolls the Duality Dice with `@randsum/games/daggerheart` and marks
  the Hope gained or Stress cleared as one undoable step; damage (`@randsum/roller`) adds the
  critical's extra, and takes a modifier of its own. A roll with several possible traits (Brawler's
  Strike, a multiclass's Spellcast) offers them in the tray; what a roll pays for (Experiences, Tag
  Team, a Rally Die) is chosen again for each roll. The session's last twenty rolls sit in sessionStorage, never in the character.
  Rests (`Rest.tsx`, rules in `rests.ts`, SRD p.52): the sheet's Rest button opens one dialog for a
  short or long rest and its two downtime moves, rolls what a move clears and marks it as one
  undoable step. A feature whose text names a limit ("once per rest", "per long rest", "per
  session") gets a mark to press when used; spent marks are `play.used`, a rest clears the ones it
  refreshes, and `play.shortRests` makes the rest after three short ones a long one.
  A card whose text clears or places tokens at a rest or a new session does so (`countersAfter` in
  `abilities.ts`); a feature with several uses has a mark for each (`usesOf`).
  Beastform and the Ranger's companion (`Beast.tsx`, `Companion.tsx`, rules in `wilds.ts`, SRD p.14-22): a Druid's
  form is `play.beastform` (with `beastBase` for a Legendary or Mythic Beast and `beastTrait` for
  Evolution), and `derive` adds its trait bonus, Evasion and attack; marking the last Hit Point
  drops it. A Beastbound Ranger's companion is `Character.companion` (name, attack, Experiences,
  training options) with its Stress in `play.companionStress`; one training option is earned per
  level plus the subclass's own, and Light in the Dark makes `hopeMax` seven. The hybrids' chosen
  advantages and features are not tracked.
  The character's artwork (`Artwork.tsx`, `portrait.ts`), beside the name on the sheet and changed on its
  Story page, is the player's own picture, scaled
  and re-encoded in the browser (WebP, EXIF dropped). Signed in it goes to R2
  (`/api/portraits/`, `server/portraits.ts`) and the character holds its key; signed out a
  smaller copy sits in localStorage beside the character (`duality.portrait.<id>`), never in
  its body, and is uploaded at the next sign-in.
  Print and share (`Share.tsx`, `print.css`): the sheet prints its marks, traits and weapons on top, then every
  card and page in full in three columns that run on from page to page (all but the Log and the Party),
  without its controls (or empty, with lines to write on, for pencil); `/build/c/<id>/cards/` (`PrintCards.tsx`) lays everything
  the character holds out as poker-size cards in the site's own frame, nine to a page. The sheet's
  own address is its link: a browser that does not hold the character opens it read-only
  (`Shared.tsx`) from the account's saved copy at `/api/sheets/<id>` (`server/sheets.ts`), without
  the player's notes, following their edits, unless the player ticked Private
  (`Character.private`). The party at a live table still sees a private
  character's sheet there.
  The party (`party.ts`, `useParty.ts`, `PartyPane.tsx`): signed in, the sheet watches every
  campaign its player sits at and finds the one its character is assigned to; the other seats'
  characters (the room never holds notes) become read-only allies. The sheet shows them in a
  Party tab, linked to their campaign sheets; Found Family and a Communion Relic offer their
  Experiences in the dice tray; `PARTY_FEATURES` lists the allies' features that reach this
  character (Rally Die, Tag Team cost, rerolls after a roll, Luckbringer, Martial Preparation),
  each with its SRD page. Nothing writes to an ally's sheet.
  The GM's "Start session" (`StartSession` in `LiveTable.tsx`), which asks first, raises the room's session
  count; each player's browser that holds the assigned character starts the session on it once
  (`sessions.ts`: once-per-session uses back, a Hope per Luckbringer) and keeps the count in
  `play.sessions`, so a character seeing a table for the first time starts nothing.
  The GM's "Level up the party" (`LevelParty.tsx`) gives each seated character below level 10 one
  level to take (`table/levelUp.ts`, kept by the room by character): the player's own sheet offers
  it until they have, and the GM sees who hasn't. Only the player's Level up changes the character.
  A domain card's own dice are read from its text (`cardDice.ts`) and rolled in the same tray, beside
  any other dice and Help an Ally (`LooseDice.tsx`). A full Stress track and the last Hit Point ask for
  what the SRD does next (`LastMarks.tsx`); vault swaps are in `DeckMoves.tsx`.
  What a class keeps for its rolls (Favor, Slayer, Rally and Prayer Dice, Wolf Form) is worked out in
  `classPools.ts`; `settleRoll.ts` turns one roll into one mark, so Undo takes back all of it.
  Active and Inventory Weapons are `primary`, `secondary` and `carried`; `hands.ts` swaps them (SRD p.55),
  and Undo takes a swap back with its Stress (`useMarks.ts`).
  Homebrew weapons and armor are kept on the character (`Character.homebrew`) in the SRD's shape under an
  `own:` slug. Look gear up with `weaponOf`/`armorOf` (`homebrew.ts`), never `find`: they know both.
  Others reading a public sheet get its numbers without its words (`numbersOnly`, DPCGL §1.8 and §2.1(b)).
  Numbers a player sets by hand are `play.bonuses` (`handBonus.ts`): marks, so Undo takes them back, and
  each is a named line in the number's working.
  A Martial Artist's stances (SRD p.13) are read from the SRD text in `stances.ts`: the ones known are
  `Character.stances`, the active one is `play.stance`, and Focus is a counter. A level up offers a stance
  and a companion's training (`LevelGains.tsx`), which can also wait for the sheet.
- **Campaigns** (`apps/web/src/campaigns`, served at `/campaigns/`): one React island with
  views on real addresses (ADR-005): the list (`/campaigns/`), a campaign (`/campaigns/g/<id>/`),
  an encounter (`/campaigns/g/<id>/e/<eid>/fight/`, a page to read with every stat block, and `.../add/`). A campaign holds the party (members can link a Builder character in the
  same browser, read live), Fear, countdowns, encounters, NPCs, a session log and notes, saved in
  localStorage (`duality.campaigns.v1`) and, signed in, to the account (`/api/campaigns`,
  `migrations/0003_campaigns.sql`, synced by `lib/savedList.ts` the way characters are). The encounter maths
  (`encounter.ts`) is the SRD's Battle Points (p.94), adjustments that follow from the roster are
  applied automatically, and countdowns follow p.91. It is drawn with the sheet's halves,
  blocks, marks and notes; its own styles are `campaigns/campaigns.css`, and a stat block is
  `campaigns/StatBlocks.tsx`. The screen that ran a fight, and who is online, went in December 2026 (Jrvs).
  A campaign page is the same for its GM and its players (`campaigns/CampaignFrame.tsx`): on the dark
  half its name, Fear (with the rests that give it, for the GM), the countdowns and who is in it, on every tab; on the light half one tab. Up to 60rem
  (`builder/PhoneTop.tsx`, shared with the sheet) the dark half is a name line, the tabs and one row of
  counters that stay in view, and the countdowns are on Overview alone. The GM's Prep tab has the rules,
  homebrew and NPCs; a player's Rules tab is there once a rule is on. Notes is the GM's alone. An address
  from before (`table/`, `scene/`, `run/`) still opens (`campaigns/store.ts`). The last tab, Kith.town, has all that is done through Kith.town
  (`campaigns/KithTab.tsx`, [ADR-006](adr/006-kith-managed-tables.md)), and nothing else does.
  Starting one, or importing one, needs the GM linked to Kith.town, or links them (`campaigns/StartDialog.tsx`,
  `server/kithStart.ts`, [ADR-006](adr/006-kith-managed-tables.md)); the ones already made carry on as they are.
- **Players and the live table** ([ADR-004](adr/004-live-table.md), `campaigns/LiveTable.tsx`,
  `src/table/`, `src/server/table/`): the GM invites players from the Party ("Invite players", a
  link to `/campaigns/join/<invite>/`); the page names the campaign and its GM, and a signed-in player joins on a press (`/campaigns/t/<id>/`), brings a Builder character (the campaign links to it: it is marked on its own sheet alone, and the Builder's list names its campaign) and stay
  members until they leave or are removed. One SQLite Durable
  Object per table (`TableRoom`) holds Fear, countdowns and the characters, and answers every
  change with a snapshot over hibernating WebSockets; D1 (`live_tables`, `table_seats`) says who
  may connect. The campaign itself stays the GM's, local-first. Everyone in a campaign opens each
  other's full sheets read-only (`campaigns/SeatSheet.tsx`); the GM edits them directly, each
  change kept in the sheet's Log as a GM edit (`campaigns/gmCopy.ts`, `server/gmSheets.ts`), and
  rolls and rests for a player who is out (`server/absence.ts`). The table runs on Kith.town on its own (its GM can only hide its tab), whose
  next session then shows to everyone at it ([ADR-006](adr/006-kith-managed-tables.md),
  `server/kithTables.ts`; the kit answers its addresses, the same on every game site).
- **Offline and install** (`apps/web/src/pwa`, `public/manifest.webmanifest`): the kit's
  service worker (`kithtown/astro/sw`, which began as this site's own) with this site's routing and
  settings, written into `/sw.js` by `src/pages/sw.js.ts` with the build time as its version.
  Pages are network-first (offline, or after four seconds of a stalled connection: the copy last
  seen, then the app's page under `/build/` or `/campaigns/`, then `/offline/`); `/_astro/` is cache-first; icons, `/search.json` and the dataset API are
  served from the cache and refreshed behind it; `/auth/` and every other `/api/` route are never
  touched (`pwa/routes.ts`). The shell (`/`, `/build/`, `/campaigns/`, `/rules/`, `/offline/`,
  search and the icons) is fetched on install into a per-build cache; pages opened, hashed files
  and data are kept across builds, bounded by count. Registered in production builds only
  (`components/Pwa.astro`). To remove the worker, ship a `/sw.js` that unregisters itself and
  deletes the `dt-*` caches. Icons are drawn from `favicon.svg` by `bun tools/make-icons.cjs`.
- **Discord bot** (`apps/discord-bot`, [ADR-003](adr/003-discord-bot.md), [setup](ops/discord-bot.md)):
  its own Worker, `duality-discord-bot`, on Discord's HTTP interactions. `/duality roll | dice | loot |
  lookup | me | sheet | campaign`, play from a saved sheet (`trait | attack | mark | damage | rest`),
  `bind | unbind` a channel to a campaign, `x-card` to pause the game (the site's own press,
  `apps/web/src/server/stopByBot.ts`), and the message menu "Look up in the SRD"; every reply is a
  Components V2 card answered in the HTTP response, so the Worker holds no token. It reads the SRD from
  `daggerheart-reference`; accounts, characters and campaigns it asks of the site's `BotGateway`
  (a service binding; it holds no database), which also takes a player's own marks, a bound
  campaign's Fear, channel bindings and feedback. The
  site's `/bot/` page lists the commands from `apps/web/src/generated/discordCommands.ts` and draws a
  roll and a lookup reply from `apps/web/src/generated/discordSamples.ts`; the bot generates both
  (`gen:command-list`, `gen:sample-replies`) and a test keeps them current.
- **Errors** ([ops/observability.md](ops/observability.md)): Workers Issues on both Workers is the
  error tracker. Caught server errors go through the kit's `reportError` (`kithtown/worker/errors`); the browser
  (`lib/observability.ts` on `kithtown/worker/errors/browser`, started in `Base.astro`) posts its errors to `/__errors`, which the
  Worker logs for Issues. No page query or hash and nothing a player wrote is ever sent.
- **Gates** (`gates.config.ts`, run by `kithtown/gates`): biome, typecheck, reference validation, no tracked rules text,
  observability wiring, tests, build, a parse of the built `/sw.js`, and the Playwright specs (`apps/web/e2e`, run on
  the built Worker in CI, on a desktop and a phone). `bun run check`, pre-push (`--fast`) and CI
  run the one list.
- **Themes:** light and dark share one set of tokens (`styles/global.css`); a page's dark half is
  `--dark`, its light half `--light`, a block on it `--block`, what comes next `--gold`, a link
  `--link`, text on the header and footer `--on-band`, and a mark's line `--frame`. `<html data-theme>` is set before the first paint (Base.astro): the device's
  setting unless Light or Dark was picked with the header's theme toggle; print is always light.
  Touch sizes (40px) are `styles/touch.css`.

## Design

**Two halves**, after the site's mark. A page's dark half says what the page is of and holds what you
set or mark there, and stays in view; the light half holds what you read or do. What is short and
about the page goes on the dark half: numbers, facts in a line, the way to more like it, where it is
from. The light half has the text: descriptions, features, cards, tables, a class's questions. A
weapon's and an armor's numbers are what their pages are for, so they lead that half, over others to
compare. A block is a tint of what it belongs to: no box, line or label in capitals round it. Small
print goes in a hover note.
`styles/halves.css` is the frame and its parts (numbers over their names, the threshold rail, the
seal on the seam, tabs, blocks, the contents list), for the character sheet and every page alike.
An Astro page fills it through Base.astro's slots: `side` (open it with `Side.astro`), `seal`, the
default one for the light half, and `more`, for what goes with the page rather than names it: last on
the dark half, and in a narrow window after the light one. There `Contents.astro` lists what is on a long page,
or in a rules page's chapter, and `Near.astro` where to go next. The contents take the height that is there and
scroll, so they never make a page longer. A page with no `side` stops the build, unless it is an `app`
that draws its own halves: the Builder's and Campaigns' React pages do, through `builder/Halves.tsx`. What floats over a page
(the stop sign, Undo, Roll, a toast) goes through `lib/Afloat.tsx` into a strip of no height just before
the footer, which sticks to the window's foot and comes to rest above the footer
(`styles/afloat.css`). The reference's own pages add `styles/reference.css`; what an
entry is, in a line and in numbers, is `lib/entry.ts`, for its page and its cards.

Tokens and type are style E "Hero's Sheet" from the design spec (project files
`design/design-spec.md`), in `apps/web/src/styles/global.css`: the split-d12 mark as `public/logo.svg` (header, footer, link previews), the app icon (the same
die in Kith.town's sign frame) as `public/favicon.svg`, League Spartan as the
stand-in for Eveleth Clean and Montserrat, both from `@fontsource`. Domain icons are CSS
masks (`.domain-icon`) recoloured with the `--domain-*` tokens.

On the Kith Framework (`kithtown/ui`): `global.css` fills the kit's `--st-*` roles from the
palette, light and dark, so every `st-*` element wears the Hero's Sheet. The footer is the kit's
`st-footer` (Base.astro): one row of links, the licence
in small text under it, and the stamps at its right. The kit's elements render on
the server with `@lit-labs/ssr`, whose DOM shim needs Node, so pages prerender under Node
(`prerenderEnvironment: 'node'` in `astro.config.ts`), not workerd: a prerendered page cannot
use workerd-only APIs. The owner's own libraries (`kithtown/*`, `@randsum/*`) are exempt from the install cooldown
(`bunfig.toml`). The Rolls by RANDSUM stamp is `@randsum/ui`'s `<randsum-rolls-by>`.
The footer's tab order is the kit's (links, then the licence, then the stamps); on a phone the links
show last.

The build goes through `kithtown/astro` (`astro.config.ts`), from the game config in
`daggerheart-reference/game`: the link-preview images, the sitemap (short reference addresses
only) and the build's refusals: a dead same-site link, a UUID in a link, a page with no title,
an unstyled or missing home page, or a bad redirect stops the build (the full list is in the
`kithtown/astro` README). It also writes `/api/info.json` (the family's contract: name, game,
editions, the dataset API's path) and `/llms.txt` (`src/llms.ts`). The dataset API's files are the
site's own pages, built with `kithtown/api`'s paths, hashes and `jsonResponse`; their shapes stay
Duality Town's own.

Every grid of cards (`.card-grid`, `.ref-grid`, `.blocks`) is plain CSS rows: each card as tall as
the tallest beside it, so an order reads across. Text is one of eight sizes, the `--fs-*` tokens
(the `style-scale` gate). Gold is only for what to press next; what is chosen
is in the other half's colour (`--pick`), and a block of a domain's stands on its `--tint-*`.
The character sheet takes nothing from the paper one: its art, frames and trade dress are Prohibited
Content (DPCGL §1.5).

## Accounts and the server routes

- **Sign-in is with Discord, Google or an email and password** (`apps/web/src/server/auth`, on the kit's
  `createAuth`). The accounts are Kith.town's: the site's own `/sign-in/`, `/sign-up/` and
  `/reset-password/` pages reach them through `/auth/hand-off/` (Discord and Google) and
  `/auth/relay/` (email). Discord's own round trip, `/auth/sign-in/` to `/auth/callback/`, is for a
  local build and for a Discord id's first sign-in here, which claims what was saved ahead for that
  player. The rest is `/auth/session/`, `/auth/sign-out/`, `/auth/delete-account/` and
  `/auth/export-account/`. PKCE, a random session token in an HttpOnly `SameSite=Lax` cookie
  (`dt_session`), only its SHA-256 in the database, thirty days and renewed in use. A write from
  another origin is refused.
- **Every signed-in route asks `identityOf(request, sql)`** (`server/auth/index.ts`) who is calling.
  New server code (Campaigns) uses it and adds its own migration; it does not make a second sign-in.
- **Server routes are Astro endpoints with `prerender = false`** (`src/pages/auth/[...path].ts`,
  `src/pages/api/characters/[...path].ts`) that hand the request to a plain function of
  `(Request, Sql)`, so the logic is tested on `bun:sqlite` with every migration applied
  (`server/__tests__/db.ts`). Bindings come from `cloudflare:workers`. Addresses end in a slash.
- **`TableRoom` is a SQLite Durable Object** declared in `cloudflare.config.ts`'s `exports` (no binding);
  `src/worker.ts` is the Worker's `main`: the adapter's handler, the room class, and the tables'
  sockets served ahead of Astro.
- **`KITH` is Kith's gateway** (a service binding to the `kith` Worker's `KithGateway`): the Kith
  table a live table is linked to ([ADR-006](adr/006-kith-managed-tables.md)). Unbound, none shows.
- **`SHARED` is the D1 database `dh-shared`**: `accounts`, `sessions`, `characters` and
  more (`apps/web/migrations/*.sql`, applied by the deploy before the Worker ships).
  Triggers keep each character's and campaign's last ten overwritten versions in `saved_versions`,
  at most one every ten minutes (one a minute when a save made it much shorter), for putting lost
  work back by hand ([ops/undo.md](ops/undo.md)).
- **`PORTRAITS` is the R2 bucket `dh-portraits`**: character artwork, one file per upload under a
  fresh UUID key, served back with a year's cache. A file is deleted when its account lets go of
  it: a save that replaces the picture, a deleted character, a deleted account. One that another
  of the account's characters names, or that another account uploaded, stays
  (`server/portraits.ts`, `dropPortraits`). Files uploaded before this rule are not swept. The
  bucket must exist before a deploy that carries the binding.
- **Characters stay local-first.** The builder reads and writes the browser's copy; for someone
  signed in, `lib/savedList.ts` (the kit's `kithtown/saving`, the same on every game site) merges it
  with the account's on sign-in and sends every later edit.
  Signed out, nothing leaves the browser. A deleted character can be put back for ten seconds: the
  account hears of it after them (`takeBack`), as it never takes a deleted id again.
- **No device overwrites another's work.** A page sends edits, not whole characters or campaigns
  (`POST /api/<list>/`), each naming the account's copy it was made on. The Worker writes the edit
  and the row in one go (`server/savedItems.ts`, `handleSavedList` in the kit) and keeps the edit in
  `saved_ops`. When the account has moved on it answers 412 with its copy, and the browser merges
  the two against what both started from and sends again. The later edit wins a single field, long
  notes keep both, and a name, a mark, gold, Fear or a countdown changed in two places is asked
  about (`builder/whichToKeep.ts`, `campaigns/whichToKeep.ts`); nothing is asked while the live
  table is open. Unsent edits wait in `duality.<list>.holding.bases`. A page loaded before this
  saves the whole item with `PUT`, which stays. The live table's GM page merges the same way for
  the room (`campaigns/roomSync.ts`).
- **Signing out removes the browser's copy** (`lib/signOut.ts`, on the kit's `signOutHere`), after
  sending what is unsaved and asking about what could not be sent. Each list keeps whose copy it is
  and what the account has of it (`duality.<list>.holding`): a lapsed session leaves the copy for the
  same account, and another account's sign-in drops it. Work made signed out belongs to nobody and
  joins whoever signs in. Deleting the account removes the copy too (`pages/account.astro`), and
  takes this site's characters off the player's Kith.town seats (`forgetKithCharacters`); with
  Kith.town away the deletion is refused. It touches no other site.
- The client's session store is `src/lib/auth/session.ts`; the header's control is
  `components/SignIn.astro`.

## Cloudflare

- One Worker, `duality-town`, on Workers Static Assets, routed to `duality.town` and
  `www.duality.town` as custom domains. The zone was registered on Cloudflare.
- Secrets on the Worker, set once with `cf workers secrets update`: `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET` (docs/ops/secrets.md). Without them sign-in answers 503 and the site
  works signed out.
- The Astro adapter adds a `SESSION` (KV) binding, pinned in `cloudflare.config.ts` to the namespace
  `duality-town-session` so no deploy tries to provision it again. Its image service is
  `passthrough`: no `IMAGES` binding, and nothing is resized on request.
- `daggerheart.town` (and `www.`) are attached to the same Worker only so their zone can redirect.
  Set in the Cloudflare dashboard, not in the repo:

  | Zone               | When host equals                             | Then                                        |
  | ------------------ | -------------------------------------------- | ------------------------------------------- |
  | `duality.town`     | `www.duality.town`                           | 301 to `https://duality.town` + path, query |
  | `daggerheart.town` | `daggerheart.town` or `www.daggerheart.town` | 301 to `https://duality.town` + path, query |

- Deploys run from GitHub Actions with the shared Deploy from alxjrvs/ci: to staging once CI (Test,
  Audit and Review) is green on `main`, to production by hand: `bun tools/workers-builds.ts build`, then `deploy` (D1
  migrations, then `cf deploy`), and the bot's `deploy-bot`. See [ops/deploys.md](ops/deploys.md), and [ops/undo.md](ops/undo.md) for the way back.

## Decisions

- [ADR-001](adr/001-mirror-su-srd.md): mirror SU-SRD's stack and conventions.
- [ADR-002](adr/002-dataset-api.md): a versioned dataset API, keyed by SRD version.
- [ADR-003](adr/003-discord-bot.md): the Discord bot, on HTTP interactions and its own Worker.
- [ADR-004](adr/004-live-table.md): the live table, a Durable Object room per campaign.
- [ADR-005](adr/005-app-addresses.md): real addresses for the apps, and a preview on every page.
- [ADR-006](adr/006-kith-managed-tables.md): a live table runs on Kith.town on its own (its GM can't take it off or hide its tab), and shows the kit's Kith section.
