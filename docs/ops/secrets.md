# Secrets

Every credential for Duality.town lives in 1Password, as SU-SRD keeps its own
in one vault. Nothing secret is committed: `ops/*.op.env` hold `op://`
references only, and a test fails on anything else.

| Where | What |
| --- | --- |
| 1Password vault `JrvsWorks` | Item `duality-cloudflare`: `credential` (API token "duality-town GitHub deploy": Workers Scripts, Workers KV, Workers Routes, D1 edit) and `account_id`. Only for deploying by hand now: Workers Builds holds its own build token ([deploys.md](deploys.md)). |
| 1Password vault `JrvsWorks` | Item `duality-discord`: an API Credential whose `username` is the client ID and `credential` the client secret of the Discord application "Duality.town" (OAuth2 redirect `https://duality.town/auth/callback/`). The Worker reads them as the secrets `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`; `ops/discord-bot.op.env` uses the same two to register the bot's commands ([discord-bot.md](discord-bot.md)). |
| 1Password Environment `duality-town` | The same variables (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) for local `.env` mounting. Created in the 1Password desktop app. |

## How it flows

Deploys run on Cloudflare Workers Builds ([deploys.md](deploys.md)), which holds
its own build token: GitHub holds no Cloudflare secret. PR CI (`ci.yml`) needs
no secrets and gets none.

By hand: see [deploys.md](deploys.md).

## Worker secrets

Sign-in's two secrets live on the Worker, not in the deploy: set them once, and again after a
rotation.

```bash
cd apps/web
op read "op://JrvsWorks/duality-discord/username" | bunx wrangler secret put DISCORD_CLIENT_ID --name duality-town
op read "op://JrvsWorks/duality-discord/credential" | bunx wrangler secret put DISCORD_CLIENT_SECRET --name duality-town
```

The build token also needs **D1 edit**: the deploy applies `apps/web/migrations` to `dh-shared`
before it ships the Worker.

Local sign-in: add `http://localhost:8788/auth/callback/` to the Discord application's redirects,
put the two values in `apps/web/dist/server/.dev.vars` after a build, apply the migrations with
`bunx wrangler d1 migrations apply dh-shared --local -c dist/server/wrangler.json`, and run
`bunx wrangler dev -c dist/server/wrangler.json --port 8788 --local-upstream localhost:8788`.

## Add a secret

1. Add the field to an item in the `JrvsWorks` vault (and the Environment).
2. Add `NAME=op://JrvsWorks/duality-<item>/<field>` to `ops/production.op.env`.
3. If a build needs it, add it as a build secret in the Worker's Settings > Builds.

## Rotate

Cloudflare token: roll it in the Cloudflare dashboard, paste the new value into
the `cloudflare` item. The Workers Builds token: roll it under My Profile > API Tokens.
