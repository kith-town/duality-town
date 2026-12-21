#!/usr/bin/env bun
/**
 * workers-builds — the commands that build and deploy the duality-town
 * Workers: the kit's `deployPreset` (`kithtown/gates/workers-builds`) from the
 * settings in `PRESET`. The shared Deploy
 * (`.github/workflows/deploy.yml`, from jrvs-works/ci) calls them once CI is
 * green on `main`, so what a deploy does is reviewed here, in git:
 *
 *   site job   build    bun tools/workers-builds.ts build
 *              deploy   bun tools/workers-builds.ts deploy
 *   bot job    deploy   bun tools/workers-builds.ts deploy-bot
 *
 * The workflow names the branch and commit as `WORKERS_CI_BRANCH` and
 * `WORKERS_CI_COMMIT_SHA` (Cloudflare Workers Builds' names, from when it ran
 * these).
 *
 * - `build`: the site's one build (`bun --filter web build`), with the commit
 *   as `PUBLIC_COMMIT_REF`, the release every browser error report carries.
 * - `deploy` (`main` only): the shared database's migrations first, so the
 *   Worker never runs ahead of its tables, then `wrangler deploy`.
 * - `deploy-bot` (`main` only): the Discord bot's Worker (apps/discord-bot)
 *   and, when the deploy holds the Discord client (`DISCORD_CLIENT_ID`,
 *   `DISCORD_CLIENT_SECRET`), its slash commands.
 *
 * Each Worker deploys from its own job. Each deploy still refuses to run in
 * a Workers Builds build of the other Worker, which would rename its deploy to
 * that Worker's.
 *
 * The deploy holds the kith-town-ci Cloudflare token (`CLOUDFLARE_API_TOKEN`,
 * D1 Edit included); nothing here prints a secret. Setup: docs/ops/deploys.md.
 *
 * Usage: bun tools/workers-builds.ts <build|deploy|deploy-bot>
 */

import { resolve } from 'node:path'
import type { BuildEnv, DeployPresetOptions, Shell } from 'kithtown/gates/workers-builds'
import { deployPreset, nodeShell, workersBuilds } from 'kithtown/gates/workers-builds'

export type { Shell }

const ROOT = resolve(import.meta.dir, '..')

/** The branch that deploys to production. */
export const PRODUCTION_BRANCH = 'main'

/** The shared database (apps/web/wrangler.jsonc, binding SHARED). */
export const DATABASE = 'dh-shared'

/** The bot's Worker, as Workers Builds names it in the bot's own build. */
export const BOT_WORKER = 'duality-discord-bot'

/** The real one: processes run from the repo root. */
export const SHELL: Shell = nodeShell(ROOT)

/** The kit's commands (`deployPreset`), from duality-town's settings. */
export const PRESET: DeployPresetOptions = {
  root: ROOT,
  production: PRODUCTION_BRANCH,
  site: {
    dir: 'apps/web',
    worker: 'duality-town',
    // Each browser error report names the deploy it came from (src/lib/observability.ts).
    commitVar: 'PUBLIC_COMMIT_REF',
    commitLength: 12,
    database: { production: DATABASE },
  },
  bot: {
    dir: 'apps/discord-bot',
    worker: BOT_WORKER,
    afterDeploy(env: BuildEnv, sh: Shell) {
      if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)
        sh.run(['bun', 'run', 'register'], { cwd: resolve(ROOT, 'apps/discord-bot') })
      else console.log('Discord client not set: slash commands left as registered.')
    },
  },
}

const run = workersBuilds(deployPreset(PRESET), { script: 'bun tools/workers-builds.ts' })

export function cli(
  argv: readonly string[] = process.argv.slice(2),
  env: BuildEnv = process.env,
  sh: Shell = SHELL,
): number {
  return run(argv, env, sh)
}

if (import.meta.main) process.exit(cli())
