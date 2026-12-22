# Secrets

Every credential for Duality.town lives in 1Password, as SU-SRD keeps its own
in one vault. Nothing secret is committed: `ops/*.op.env` hold `op://`
references only, and a test fails on anything else.

| Where                                | What                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1Password vault `Kith`               | Item `duality-cloudflare`: `credential` (API token "duality-town GitHub deploy": Workers Scripts, Workers KV, Workers Routes, D1 edit) and `account_id`. Only for deploying by hand: CI deploys with the `kith-town-ci` 1Password Environment's token ([deploys.md](deploys.md)).                                                                                                                                     |
| 1Password vault `Kith`               | Item `duality-discord`: an API Credential whose `username` is the client ID and `credential` the client secret of the Discord application "Duality.town" (OAuth2 redirect `https://duality.town/auth/callback/`). The Worker reads them as the secrets `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`; `ops/discord-bot.op.env` uses the same two to register the bot's commands ([discord-bot.md](discord-bot.md)). |
| 1Password Environment `duality-town` | The same variables (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) for local `.env` mounting. Created in the 1Password desktop app.                                                                                                                                                                                                                                                                                 |

## How it flows

Deploys run from GitHub Actions ([deploys.md](deploys.md)) once CI is green on
`main`. GitHub holds only `OP_SERVICE_ACCOUNT_TOKEN` and the variable
`OP_ENVIRONMENT_ID`; the deploy loads `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
and the bot's `DUALITY_DISCORD_CLIENT_ID` / `DUALITY_DISCORD_CLIENT_SECRET` from the
`kith-town-ci` 1Password Environment. PR CI (`ci.yml`) needs no secrets and gets none.

By hand: see [deploys.md](deploys.md).

## Worker secrets

Sign-in's two secrets live on the Worker, not in the deploy: set them once, and again after a
rotation. Sign in first with `bunx cf auth login`: `cf` doesn't use wrangler's sign-in. The `tr`
drops stray spaces and line ends, which `cf` would store.

```bash
op read "op://Kith/duality-discord/username" | tr -d '[:space:]' | bunx cf workers secrets update DISCORD_CLIENT_ID --worker duality-town --type secret_text
op read "op://Kith/duality-discord/credential" | tr -d '[:space:]' | bunx cf workers secrets update DISCORD_CLIENT_SECRET --worker duality-town --type secret_text
```

The feedback desk's GitHub token (`GITHUB_FEEDBACK_TOKEN`) lives there too. It is the one
salvageunion.io uses: the fine-grained token "GITHUB_FEEDBACK_TOKEN SalvageUnion-io" (owner
kith-town, `SalvageUnion-io` and `duality-town`, Issues read and write), kept in the `Kith`
item `susrd-github-feedback-token`. It expires on 2027-01-12: regenerate it there and set it on
both Workers. Without it, notes from `/feedback/` and `/duality feedback` wait unfiled (a week at
most; `src/server/feedback.ts`).

```bash
op read "op://Kith/susrd-github-feedback-token/credential" | tr -d '[:space:]' | bunx cf workers secrets update GITHUB_FEEDBACK_TOKEN --worker duality-town --type secret_text
```

The build token also needs **D1 edit**: the deploy applies `apps/web/migrations` to `dh-shared`
before it ships the Worker.

Local sign-in: add `http://localhost:8788/auth/callback/` to the Discord application's redirects,
put the two values in `apps/web/dist/server/.dev.vars` after a build, apply the migrations with
`bunx wrangler d1 migrations apply dh-shared --local -c dist/server/wrangler.json`, and run
`bunx wrangler dev -c dist/server/wrangler.json --port 8788 --local-upstream localhost:8788`.

Staging has one: the webhook of the Kith.town server's Staging channel (Edit Channel → Integrations
→ Webhooks → "Staging sites"), on its bot's Worker.

```bash
pbpaste | tr -d '[:space:]' | bunx cf workers secrets update DISCORD_WEBHOOK_URL --worker duality-discord-bot-staging --type secret_text
```

## Add a secret

1. Add the field to an item in the `Kith` vault (and the Environment).
2. Add `NAME=op://Kith/duality-<item>/<field>` to `ops/production.op.env`.
3. If a deploy needs it, add it to the `kith-town-ci` 1Password Environment and to `keys` in
   `.github/workflows/deploy.yml`. Keys reach the deploy command only, never the build.

## Rotate

Cloudflare token: roll it in the Cloudflare dashboard, paste the new value into
the `cloudflare` item. The deploy's token is `CLOUDFLARE_API_TOKEN` in the `kith-town-ci`
1Password Environment, shared by every JRVS.works site; the repo's
`OP_SERVICE_ACCOUNT_TOKEN` is the `kith-town-ci` service account's.

The bot's token (`DISCORD_TOKEN`) lives on the bot's Worker, `duality-discord-bot`. Only its relay
uses it (`apps/discord-bot/src/relay.ts`), to post a live table's moments to the campaign's bound
channel; every other reply goes back in an interaction's response. It is the Discord application
"Duality.town"'s bot token (Developer Portal → Bot → Reset Token). Set it with
`bunx cf workers secrets update DISCORD_TOKEN --worker duality-discord-bot --type secret_text` and keep it in the `JrvsWorks`
vault. Without it the relay answers that posting is not set up, and nothing posts.
