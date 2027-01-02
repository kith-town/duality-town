# AGENTS.md

Guidance for every coding agent here. Instructions only: history is in git.
This repo follows the patterns of `kith-town/SalvageUnion-io` (salvageunion.io);
when in doubt, do what it does.

## Where things are

- [`docs/PLAN.md`](docs/PLAN.md): what we are building, in what order.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): what is true now, and the decisions (`docs/adr/`).
- **Rules text:** gitignored here (`rules/*`); the private `kith-town/dh-rules` repo is the
  source. In a cloud session attach it as a second repo, then `bun run rules:find <term>`.
- **Licence:** the DPCGL in `kith-town/dh-rules` (`license/`) is the source of truth: read it before any
  decision about names, content, formats or attribution. [`LICENSE.md`](LICENSE.md) summarizes it. Only SRD content (Public Game Content under the DPCGL) may
  appear on the site or in this repo, and The Void's playtest files in `data/playtest/`, always tagged
  Playtest (Jrvs). Never the core rulebook's own text, art, maps or trade dress.

## Critical Rules

- No needless scrolling (Jrvs): a page scrolls only when its content demands it. The footer sits
  at the foot of the screen on a short page and below the content on a long one, never fixed.
- Do NOT add features, schema changes or UI that were not requested; suggest them instead.
- Asked to 'plan' or 'prepare', write only the plan; implement only when asked.
- Never copy text from `dh-rules` that is not in the SRD into this repo, a PR body, an issue or a commit message.

## Build & Validation

```bash
bun install          # also installs the git hooks
bun run dev          # the site on the Astro dev server
bun run check --fast # every gate but tests, build and browser specs (pre-push runs it)
bun run check        # every gate, browser specs included: CI's job, not a local step
bun --filter <workspace> test <file>   # just the tests you touched
bun run test | e2e | lint | format | typecheck | build
```

A new gate goes in the registry in `gates.config.ts` (run by `kithtown/gates`), which `check`, pre-push and CI all read.

## Code Conventions

- **Bun** only, never npm/yarn. Biome is the only formatter and linter.
- Game-data types come from `daggerheart-reference`. Data is edited as JSON and validated
  (`bun --filter daggerheart-reference validate`).
- Entity links use slugs, never ids: `/classes/bard/`.
- Every entity carries `source: { book, page }`, the SRD page it came from.

## Before you push

1. Run the tests your change touches. The push itself runs `bun run check --fast`; CI runs the
   whole suite and the browser specs, so don't run those here except one spec you are fixing.
2. Once, when the change is finished: `/code-review low` for a small change, `/code-review medium`
   for the rest, never higher unless Jrvs asks. Fix what it finds.
3. `bun review-stamp stamp pass`. CI's Review check fails any commit without a passing stamp for its
   exact diff, so a later edit needs a new review and stamp. Never stamp without the review. The
   stamp refuses merge commits: rebase onto `main`, never merge it in.

## Merging

One pull request per ask, related changes together, never a stack. Open it ready for review, not as
a draft, turn on auto-merge (squash) and stop: come back only for a failed check or a conflict.
Leave auto-merge off only when Jrvs says to hold it or a finding is unfixed.

`main` requires the shared checks from [alxjrvs/ci](https://github.com/alxjrvs/ci): Test, Audit
and Review. Titles are conventional commits with a scope
(`feat(web):`, `fix(reference):`, `ci:`). Players read the `feat`, `fix` and `perf` titles on /whats-new/: say what
changed for them, and use another type (`chore`, `refactor`) for what they can't notice.
