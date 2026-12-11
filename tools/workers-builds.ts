#!/usr/bin/env bun
/**
 * workers-builds — the commands that build and deploy the duality-town
 * Workers, on the kit's `@srdtown/gates/workers-builds`. The shared Deploy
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
 * Each Worker deploys from its own job. `deploy-bot` still refuses to run in
 * a Workers Builds build of another Worker, which would rename its deploy to
 * that Worker's.
 *
 * The deploy holds the jrvs-works-ci Cloudflare token (`CLOUDFLARE_API_TOKEN`,
 * D1 Edit included); nothing here prints a secret. Setup: docs/ops/deploys.md.
 *
 * Usage: bun tools/workers-builds.ts <build|deploy|deploy-bot>
 */

import { join, resolve } from 'node:path'
import type { BuildEnv, Shell } from '@srdtown/gates/workers-builds'
import {
  branchOf,
  nodeShell,
  onlyOn,
  refuseOtherBuild,
  workersBuilds,
} from '@srdtown/gates/workers-builds'

export type { Shell }

const ROOT = resolve(import.meta.dir, '..')
const WEB = join(ROOT, 'apps/web')
const BOT = join(ROOT, 'apps/discord-bot')

/** The branch that deploys to production. */
export const PRODUCTION_BRANCH = 'main'

/** The shared database (apps/web/wrangler.jsonc, binding SHARED). */
export const DATABASE = 'dh-shared'

/** The real one: processes run from the repo root. */
export const SHELL: Shell = nodeShell(ROOT)

function build(env: BuildEnv, sh: Shell): void {
  // Not the kit's commitOf, which throws without git: a build with no history still ships,
  // its reports naming release 'unknown'.
  const sha =
    env.WORKERS_CI_COMMIT_SHA || sh.read(['git', 'rev-parse', 'HEAD'])?.trim() || 'unknown'
  console.log(`Building ${branchOf(env, sh)} at ${sha}`)
  // Each browser error report names the deploy it came from (src/lib/observability.ts).
  sh.run(['bun', '--filter', 'web', 'build'], { env: { PUBLIC_COMMIT_REF: sha.slice(0, 12) } })
}

function deploy(env: BuildEnv, sh: Shell): void {
  onlyOn(branchOf(env, sh), PRODUCTION_BRANCH, true, 'deploy')
  sh.run(['bunx', 'wrangler', 'd1', 'migrations', 'apply', DATABASE, '--remote'], { cwd: WEB })
  sh.run(['bunx', 'wrangler', 'deploy'], { cwd: WEB })
}

/** The bot's Worker, as Workers Builds names it in the bot's own build. */
export const BOT_WORKER = 'duality-discord-bot'

function deployBot(env: BuildEnv, sh: Shell): void {
  onlyOn(branchOf(env, sh), PRODUCTION_BRANCH, true, 'deploy-bot')
  // Workers Builds deploys under the name of the Worker the build belongs to
  // (WRANGLER_CI_OVERRIDE_NAME); in any other Worker's build this would replace it.
  refuseOtherBuild(env, BOT_WORKER, 'deploy-bot')
  sh.run(['bunx', 'wrangler', 'deploy'], { cwd: BOT })
  if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)
    sh.run(['bun', 'run', 'register'], { cwd: BOT })
  else console.log('Discord client not set: slash commands left as registered.')
}

const run = workersBuilds(
  { build, deploy, 'deploy-bot': deployBot },
  { script: 'bun tools/workers-builds.ts' },
)

export function cli(
  argv: readonly string[] = process.argv.slice(2),
  env: BuildEnv = process.env,
  sh: Shell = SHELL,
): number {
  return run(argv, env, sh)
}

if (import.meta.main) process.exit(cli())
