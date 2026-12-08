#!/usr/bin/env bun
/**
 * workers-builds — the commands Cloudflare Workers Builds runs for the
 * duality-town Worker, as SU-SRD's tools/workers-builds.ts. The dashboard
 * holds one line per command, each a call to this file, so what a build does
 * is reviewed here, in git:
 *
 *   duality-town         build    bun tools/workers-builds.ts build
 *                        deploy   bun tools/workers-builds.ts deploy
 *   duality-discord-bot  build    (none)
 *                        deploy   bun tools/workers-builds.ts deploy-bot
 *
 * - `build`: the site's one build (`bun --filter web build`), with the commit
 *   as `PUBLIC_COMMIT_REF`, the release every browser error report carries.
 * - `deploy` (`main` only): the shared database's migrations first, so the
 *   Worker never runs ahead of its tables, then `wrangler deploy`.
 * - `deploy-bot` (`main` only): the Discord bot's Worker (apps/discord-bot)
 *   and, when the build holds the Discord client (`DISCORD_CLIENT_ID`,
 *   `DISCORD_CLIENT_SECRET` build secrets), its slash commands.
 *
 * Each Worker deploys from its own Workers Builds connection, as SU-SRD's
 * su-discord-bot does. Never deploy a second Worker from one build: Workers
 * Builds renames every `wrangler deploy` in a build to that build's Worker, so
 * the bot would replace the site (it did, once). `deploy-bot` refuses to run
 * in the site's build for that reason.
 *
 * Builds hold Cloudflare's build token (`CLOUDFLARE_API_TOKEN`, D1 Edit
 * included); nothing here prints a secret. Setup: docs/ops/deploys.md.
 *
 * Usage: bun tools/workers-builds.ts <build|deploy|deploy-bot>
 */

import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const WEB = join(ROOT, 'apps/web')
const BOT = join(ROOT, 'apps/discord-bot')

/** The branch Workers Builds deploys to production. */
export const PRODUCTION_BRANCH = 'main'

/** The shared database (apps/web/wrangler.jsonc, binding SHARED). */
export const DATABASE = 'dh-shared'

type Env = Record<string, string | undefined>

/** What the commands touch outside themselves, so the tests can stand in for it. */
export type Shell = {
  /** Run a command with the build's output; throws when it fails. */
  run(cmd: string[], opts?: { cwd?: string; env?: Env }): void
  /** A command's output, or null when it fails. */
  read(cmd: string[]): string | null
}

/** The real one: Bun's processes, from the repo root. */
export const SHELL: Shell = {
  run(cmd, opts = {}) {
    console.log(`$ ${cmd.join(' ')}`)
    const proc = Bun.spawnSync(cmd, {
      cwd: opts.cwd ?? ROOT,
      env: { ...process.env, ...opts.env },
      stdout: 'inherit',
      stderr: 'inherit',
    })
    if (proc.exitCode !== 0) throw new Error(`${cmd.join(' ')} exited ${proc.exitCode}`)
  },
  read(cmd) {
    const proc = Bun.spawnSync(cmd, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' })
    return proc.exitCode === 0 ? proc.stdout.toString().trim() : null
  },
}

/** The branch being built: Workers Builds names it, else git does. */
export function branchOf(env: Env, sh: Shell): string {
  const branch = env.WORKERS_CI_BRANCH || sh.read(['git', 'rev-parse', '--abbrev-ref', 'HEAD'])
  if (!branch) throw new Error('could not tell which branch this is')
  return branch
}

function build(env: Env, sh: Shell): void {
  const sha = env.WORKERS_CI_COMMIT_SHA || sh.read(['git', 'rev-parse', 'HEAD']) || 'unknown'
  console.log(`Building ${branchOf(env, sh)} at ${sha}`)
  // Each browser error report names the deploy it came from (src/lib/observability.ts).
  sh.run(['bun', '--filter', 'web', 'build'], { env: { PUBLIC_COMMIT_REF: sha.slice(0, 12) } })
}

function deploy(env: Env, sh: Shell): void {
  const branch = branchOf(env, sh)
  if (branch !== PRODUCTION_BRANCH) {
    throw new Error(`deploy runs only on ${PRODUCTION_BRANCH} (this is ${branch})`)
  }
  sh.run(['bunx', 'wrangler', 'd1', 'migrations', 'apply', DATABASE, '--remote'], { cwd: WEB })
  sh.run(['bunx', 'wrangler', 'deploy'], { cwd: WEB })
}

/** The bot's Worker, as Workers Builds names it in the bot's own build. */
export const BOT_WORKER = 'duality-discord-bot'

function deployBot(env: Env, sh: Shell): void {
  const branch = branchOf(env, sh)
  if (branch !== PRODUCTION_BRANCH) {
    throw new Error(`deploy-bot runs only on ${PRODUCTION_BRANCH} (this is ${branch})`)
  }
  // Workers Builds deploys under the name of the Worker the build belongs to
  // (WRANGLER_CI_OVERRIDE_NAME); in any other Worker's build this would replace it.
  const building = env.WRANGLER_CI_OVERRIDE_NAME
  if (building && building !== BOT_WORKER) {
    throw new Error(`deploy-bot belongs to the ${BOT_WORKER} build, not ${building}'s`)
  }
  sh.run(['bunx', 'wrangler', 'deploy'], { cwd: BOT })
  if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)
    sh.run(['bun', 'run', 'register'], { cwd: BOT })
  else console.log('Discord client not set: slash commands left as registered.')
}

const COMMANDS: Record<string, (env: Env, sh: Shell) => void> = {
  build,
  deploy,
  'deploy-bot': deployBot,
}

export function cli(
  argv: readonly string[] = process.argv.slice(2),
  env: Env = process.env,
  sh: Shell = SHELL,
): number {
  const command = COMMANDS[argv[0] ?? '']
  if (!command) {
    console.error(`usage: bun tools/workers-builds.ts <${Object.keys(COMMANDS).join('|')}>`)
    return 2
  }
  try {
    command(env, sh)
    return 0
  } catch (error) {
    console.error(`FATAL: ${(error as Error).message}`)
    return 1
  }
}

if (import.meta.main) process.exit(cli())
