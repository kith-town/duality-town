#!/usr/bin/env bun
/**
 * workers-builds — the commands that build and deploy the duality-town
 * Workers: the kit's `deployPreset` (`kithtown/gates/workers-builds`) from the
 * settings in `PRESET`. The shared Deploy
 * (`.github/workflows/deploy.yml`, from alxjrvs/ci) calls them once CI is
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
 * - `deploy` (`main` only): the shared database's migrations first,
 *   so the Worker never runs ahead of its tables, then the live site's hashed files, then `cf deploy` of that build.
 * - `deploy-bot` (`main` only): the Discord bot's Worker (apps/discord-bot)
 *   and, when the deploy holds the Discord client (`DISCORD_CLIENT_ID`,
 *   `DISCORD_CLIENT_SECRET`), its slash commands.
 *
 * With `TARGET=staging` each of them is for staging instead: `--mode staging`
 * of each `cloudflare.config.ts`, its own database, and no slash commands.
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
import { deployPreset, nodeShell, targetOf, workersBuilds } from 'kithtown/gates/workers-builds'

export type { Shell }

const ROOT = resolve(import.meta.dir, '..')

/** The branch that deploys to production. */
export const PRODUCTION_BRANCH = 'main'

/** The shared database's ids, as apps/web/cloudflare.config.ts binds them (SHARED): cf takes no names. */
export const DATABASE = {
  production: 'b6bfe2cb-33d9-41d1-af14-d43c92292a4c', // dh-shared
  staging: '477a909d-097f-42b8-aa77-7f9e5844d639' // dh-shared-staging
} as const

/** The bot's Worker, as Workers Builds names it in the bot's own build. */
export const BOT_WORKER = 'duality-discord-bot'

/** The real one: processes run from the repo root. */
export const SHELL: Shell = nodeShell(ROOT)

/** The kit's commands (`deployPreset`), from duality-town's settings. */
export const PRESET: DeployPresetOptions = {
  root: ROOT,
  production: PRODUCTION_BRANCH,
  cf: true,
  site: {
    dir: 'apps/web',
    worker: 'duality-town',
    // Each browser error report names the deploy it came from (src/lib/observability.ts).
    commitVar: 'PUBLIC_COMMIT_REF',
    commitLength: 12,
    database: DATABASE,
    // The last release's styles and scripts stay a day, for a page from just before a deploy.
    carry: { production: 'https://duality.town', staging: 'https://staging.duality.town' },
    // What a green main deploys: `--mode staging` of each cloudflare.config.ts. It talks to
    // staging.kith.town alone, and `staging.sql` gives every campaign a channel.
    staging: {
      worker: 'duality-town-staging',
      vars: {
        KITH_ORIGIN: 'https://staging.kith.town',
        PUBLIC_SITE_ORIGIN: 'https://staging.duality.town'
      },
      sql: 'apps/web/staging.sql'
    }
  },
  bot: {
    dir: 'apps/discord-bot',
    worker: BOT_WORKER,
    stagingWorker: 'duality-discord-bot-staging',
    afterDeploy(env: BuildEnv, sh: Shell) {
      // The commands are the live bot's: staging shares its Discord application.
      if (targetOf(env) === 'staging') return
      if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)
        sh.run(['bun', 'run', 'register'], { cwd: resolve(ROOT, 'apps/discord-bot') })
      else console.log('Discord client not set: slash commands left as registered.')
    }
  }
}

const run = workersBuilds(deployPreset(PRESET), { script: 'bun tools/workers-builds.ts' })

export function cli(
  argv: readonly string[] = process.argv.slice(2),
  env: BuildEnv = process.env,
  sh: Shell = SHELL
): number {
  return run(argv, env, sh)
}

if (import.meta.main) process.exit(cli())
