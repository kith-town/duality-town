# Secrets

Every credential for Duality.town lives in 1Password, as SU-SRD keeps its own
in one vault. Nothing secret is committed: `ops/*.op.env` hold `op://`
references only, and a test fails on anything else.

| Where | What |
| --- | --- |
| 1Password vault `DualityTown` | Item `cloudflare`: `credential` (API token "duality-town GitHub deploy": Workers Scripts, Workers KV, Workers Routes edit on duality.town and daggerheart.town) and `account_id`. |
| 1Password Environment `duality-town` | The same variables (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) for local `.env` mounting. Created in the 1Password desktop app. |
| 1Password service account `duality-town-github` | Read-only on the `DualityTown` vault (and the Environment). Can't be edited: revoke and recreate to change it. |
| GitHub Environment `production` (main only) | One secret, `OP_SERVICE_ACCOUNT_TOKEN`: the service account's token. |

## How it flows

`deploy-cloudflare.yml` runs on push to `main` in the `production` Environment,
runs `bun run check`, loads the references in `ops/production.op.env` with
`1password/load-secrets-action`, and runs `wrangler deploy`. PR CI (`ci.yml`)
needs no secrets and gets none: a pull request never sees production tokens.

Locally: `op run --env-file=ops/production.op.env -- bunx wrangler deploy`.

## Add a secret

1. Add the field to an item in the `DualityTown` vault (and the Environment).
2. Add `NAME=op://DualityTown/<item>/<field>` to `ops/production.op.env`.
3. Add the same `NAME: op://…` line to the "Load secrets" step.

## Rotate

Cloudflare token: roll it in the Cloudflare dashboard, paste the new value into
the `cloudflare` item. Service account token: create a new service account,
replace `OP_SERVICE_ACCOUNT_TOKEN` in the GitHub `production` Environment,
revoke the old one.
