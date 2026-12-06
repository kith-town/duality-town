# Deploys

duality.town deploys with Cloudflare Workers Builds, the Worker's own Git
integration, as salvageunion.io does. Every push to `main` builds and deploys;
pull requests are gated by GitHub CI (`CI Success`) before they can merge.

## What a build runs

The dashboard holds one line per command, each a call to
[`tools/workers-builds.ts`](../../tools/workers-builds.ts), so what a build
does is reviewed in git:

| Setting (Worker `duality-town` > Settings > Builds) | Value |
| --- | --- |
| Git repository | `DhSRD/duality-town` |
| Production branch | `main` |
| Root directory | `/` (the repo root) |
| Build command | `bun tools/workers-builds.ts build` |
| Deploy command | `bun tools/workers-builds.ts deploy` |
| Builds for non-production branches | Off (no Preview database yet) |
| API token | The account's Workers Builds token, with **D1 Edit** added |

Bun comes from `packageManager` in `package.json`.

`deploy` applies `apps/web/migrations` to `dh-shared` first, so the Worker never
runs ahead of its tables, then runs `wrangler deploy` from `apps/web`. It refuses
any branch but `main`.

## By hand

```bash
bun run build
cd apps/web
op run --env-file=../../ops/production.op.env -- bunx wrangler d1 migrations apply dh-shared --remote
op run --env-file=../../ops/production.op.env -- bunx wrangler deploy
```
