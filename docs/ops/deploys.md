# Deploys

duality.town and its Discord bot deploy from GitHub Actions with the shared
Deploy from [jrvs-works/ci](https://github.com/jrvs-works/ci), as every
JRVS.works site does: [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)
runs once CI (Test, Audit and Review) is green on `main`, and only for `main`'s
head. A red CI deploys nothing. To redeploy, re-run the last green Deploy run.

Each job calls [`tools/workers-builds.ts`](../../tools/workers-builds.ts), so
what a deploy does is reviewed in git (the file keeps its name from when
Cloudflare Workers Builds ran it, and reads the branch from `WORKERS_CI_BRANCH`):

| Job    | Worker                | Runs                                                                                                                                                                                                                       |
| ------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site` | `duality-town`        | `build` (the site, its commit as `PUBLIC_COMMIT_REF`), then `deploy`: `apps/web/migrations` on `dh-shared` first, so the Worker never runs ahead of its tables, then `wrangler deploy`. https://duality.town/ must answer. |
| `bot`  | `duality-discord-bot` | `deploy-bot`: `wrangler deploy` from `apps/discord-bot`, then the slash commands. Only when something since its last deploy touches the bot (`paths` in the workflow).                                                     |

Credentials come from the `kith-town-ci` 1Password Environment: `CLOUDFLARE_API_TOKEN`
(D1 Edit included), `CLOUDFLARE_ACCOUNT_ID`, and for the bot
`DUALITY_DISCORD_CLIENT_ID` and `DUALITY_DISCORD_CLIENT_SECRET`. The repo is
private, so it holds its own `OP_SERVICE_ACCOUNT_TOKEN` secret and
`OP_ENVIRONMENT_ID` variable. A missing one is a red deploy.

Workers Builds must stay disconnected (Worker > Settings > Builds > Disconnect, on both
Workers), or a push would deploy twice, once without waiting for CI.

Previews are off. Turning them on needs a Preview database first, like
salvageunion.io's `su-shared-preview`.

## By hand

```bash
bun run build
cd apps/web
op run --env-file=../../ops/production.op.env -- bunx wrangler d1 migrations apply dh-shared --remote
op run --env-file=../../ops/production.op.env -- bunx wrangler deploy
```
