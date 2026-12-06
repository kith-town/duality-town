# ADR-001: Mirror SU-SRD

## Decision

duality-town takes SU-SRD's (salvageunion.io) stack and conventions, scaled down to what an
SRD-only site needs on day one:

1. **Bun monorepo**: `apps/*`, `packages/*`, `tools`; exact pins; a 3-day `minimumReleaseAge`
   supply-chain cooldown (`bunfig.toml`).
2. **One app, one build**: Astro pre-renders the reference and the Cloudflare adapter builds the one
   Worker. The app (`/build`, `/campaign`) will be React + TanStack Router in the same build, as
   salvageunion.io/build is.
3. **A data package** that is the single source of game data, schema-validated, consumed by the
   site (and later a JSON API and a Discord bot).
4. **Cloudflare only**: Workers Static Assets, D1 for shared data, SQLite Durable Object rooms for
   live games, R2 for files. Built and deployed by Workers Builds (`tools/workers-builds.ts`), as SU-SRD.
5. **Rules text stays private**: PDFs and extracted text live in the private `dh-rules` repo;
   this repo gitignores `rules/*` and a gate refuses tracked rules files.
6. **One gate registry** (`tools/check.ts`) read by `check`, pre-push and CI; Biome is the only
   formatter; lefthook runs the hooks.

## Left out until needed

SU-SRD's gates package, coverage floors, Playwright e2e, preview deploys, release/version-bump
workflow, Discord bot, PWA, and Claude review workflows. Add each when the thing it guards exists.
