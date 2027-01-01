# Deploys

duality.town and its Discord bot deploy from GitHub Actions with the shared
Deploy from [alxjrvs/ci](https://github.com/alxjrvs/ci), as every
JRVS.works site does: [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)
sends `main`'s head to [staging](#staging) once CI (Test, Audit and Review) is green.
A red CI deploys nothing. To redeploy, re-run the last green Deploy run.

**Production is by hand:** Actions > Deploy > Run workflow, on `main` (or
`gh workflow run deploy.yml --ref main`). It sends the commit staging runs, its migrations
included, to duality.town and its bot. One run can carry several merges, so a migration that
drops something merges only once the code that stopped using it is live on duality.town, not
just on staging.

A GitHub release is what went live, as on Kith.town and SalvageUnion.io: once duality.town
answers, the run tags the commit `vYYYY.MM.DD` (UTC; a second that day is `.2`) and lists its
pull requests. A merge releases nothing.

Each job calls [`tools/workers-builds.ts`](../../tools/workers-builds.ts), so
what a deploy does is reviewed in git (the file keeps its name from when
Cloudflare Workers Builds ran it, and reads the branch from `WORKERS_CI_BRANCH`). For production:

| Job    | Worker                | Runs                                                                                                                                                                                                                 |
| ------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site` | `duality-town`        | `build` (the site, its commit as `PUBLIC_COMMIT_REF`), then `deploy`: `apps/web/migrations` on `dh-shared` first, so the Worker never runs ahead of its tables, then `cf deploy`. https://duality.town/ must answer. |
| `bot`  | `duality-discord-bot` | `deploy-bot`: `cf deploy` from `apps/discord-bot`, then the slash commands. Only when something since its last deploy touches the bot (`paths` in the workflow).                                                     |

Credentials come from the `kith-town-ci` 1Password Environment: `CLOUDFLARE_API_TOKEN`
(D1 Edit included), `CLOUDFLARE_ACCOUNT_ID`, and for the bot
`DUALITY_DISCORD_CLIENT_ID` and `DUALITY_DISCORD_CLIENT_SECRET`. The repo is
private, so it holds its own `OP_SERVICE_ACCOUNT_TOKEN` secret and
`OP_ENVIRONMENT_ID` variable. A missing one is a red deploy.

Workers Builds must stay disconnected (Worker > Settings > Builds > Disconnect, on both
Workers), or a push would deploy twice, once without waiting for CI.

There are no Previews: staging is where a change is tried.

## Staging

https://staging.duality.town is `STAGING` in both `cloudflare.config.ts` files (`--mode staging`): Workers
`duality-town-staging` and `duality-discord-bot-staging`, with their own D1 (`dh-shared-staging`),
buckets and KV. `TARGET=staging` sends each `tools/workers-builds.ts` command there. A new binding
reaches both; what differs between them is a field of `Target`.

- It talks to staging.kith.town alone (`KITH_ORIGIN`, the `KITH` binding), never the live site.
- Sign in goes through staging.kith.town. Its own Discord round trip is not set up, so it has no
  `DISCORD_CLIENT_ID` or `DISCORD_CLIENT_SECRET`, and an account made ahead for a Discord username
  is not claimed there.
- Every Discord post lands in the one Staging channel of the Kith.town server, through a webhook
  that can post nowhere else (`DISCORD_WEBHOOK_URL`, [secrets.md](secrets.md)); the bot holds no
  token. `apps/web/staging.sql`, run after the migrations, counts every campaign with a table as
  bound to a channel, so nobody binds one.
- Slash commands and their buttons stay on production: Discord sends each
  application's to one place.
- The staging Workers bind each other, so a new one needs a placeholder Worker exporting its
  entrypoints before the first deploy that names it.
- Search engines are told not to list it (`X-Robots-Tag`).

## By hand

`cf deploy --prebuilt` ships the last build, so build first. Without `--force` it stops when someone has edited the
Worker in the dashboard; the deploy passes it, so the config wins.

```bash
bun run build
cd apps/web
op run --env-file=../../ops/production.op.env -- bunx cf d1 migrations apply b6bfe2cb-33d9-41d1-af14-d43c92292a4c --dir migrations   # dh-shared
op run --env-file=../../ops/production.op.env -- bunx cf deploy --prebuilt
```
