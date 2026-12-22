import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cli, DATABASE_IDS, type Shell } from '../workers-builds'

const SQL = readFileSync(resolve(import.meta.dir, '../../apps/web/staging.sql'), 'utf8')

/** A shell that records what would run, on a repo checked out at `branch`. */
function fake(branch = 'main', fail?: string, built = 'duality-town') {
  const ran: string[] = []
  const sh: Shell = {
    run(cmd) {
      ran.push(cmd.join(' '))
      if (fail && cmd.join(' ').includes(fail)) throw new Error(`${fail} failed`)
    },
    read: cmd => (cmd.includes('--abbrev-ref') ? `${branch}\n` : 'abc123\n'),
    file: path => (path.endsWith('wrangler.json') ? JSON.stringify({ name: built }) : SQL)
  }
  return { sh, ran }
}

describe('workers-builds', () => {
  test('build builds the site', () => {
    const { sh, ran } = fake()
    expect(cli(['build'], {}, sh)).toBe(0)
    expect(ran).toEqual(['bun --filter web build'])
  })

  test('build names the commit, the release each browser error report carries', () => {
    const envs: unknown[] = []
    const sh: Shell = {
      run: (_cmd, opts) => void envs.push(opts?.env),
      read: () => 'main',
      file: () => ''
    }
    expect(cli(['build'], { WORKERS_CI_COMMIT_SHA: '0123456789abcdef' }, sh)).toBe(0)
    expect(envs).toEqual([{ PUBLIC_COMMIT_REF: '0123456789ab' }])
  })

  test('build reads the commit from git without its newline when Workers Builds names none', () => {
    const envs: unknown[] = []
    const sh: Shell = {
      run: (_cmd, opts) => void envs.push(opts?.env),
      read: () => '0123456789abcdef\n',
      file: () => ''
    }
    expect(cli(['build'], {}, sh)).toBe(0)
    expect(envs).toEqual([{ PUBLIC_COMMIT_REF: '0123456789ab' }])
  })

  test('deploy migrates the shared database before it ships the site, and ships nothing else', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran).toEqual([
      'bunx cf d1 migrations apply b6bfe2cb-33d9-41d1-af14-d43c92292a4c --dir migrations',
      'bunx wrangler deploy'
    ])
  })

  test('the ids cf migrates are the databases the Worker binds', () => {
    const config = readFileSync(resolve(import.meta.dir, '../../apps/web/wrangler.jsonc'), 'utf8')
    const bound = config.matchAll(/"database_name": "([^"]+)",\s*"database_id": "([^"]+)"/g)
    expect(Object.fromEntries([...bound].map(m => [m[1], m[2]]))).toEqual(DATABASE_IDS)
  })

  test('deploy-bot ships the bot, and registers commands only with the Discord client', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy-bot'], { WRANGLER_CI_OVERRIDE_NAME: 'duality-discord-bot' }, sh)).toBe(0)
    expect(ran).toEqual(['bunx wrangler deploy'])
    const env = { DISCORD_CLIENT_ID: 'id', DISCORD_CLIENT_SECRET: 's' }
    const second = fake()
    expect(cli(['deploy-bot'], env, second.sh)).toBe(0)
    expect(second.ran.at(-1)).toBe('bun run register')
  })

  test('deploy-bot refuses to run in the site’s build, where it would replace the site', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy-bot'], { WRANGLER_CI_OVERRIDE_NAME: 'duality-town' }, sh)).toBe(1)
    expect(ran).toEqual([])
  })

  test('deploy refuses to run in the bot’s build, where it would replace the bot', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy'], { WRANGLER_CI_OVERRIDE_NAME: 'duality-discord-bot' }, sh)).toBe(1)
    expect(ran).toEqual([])
  })

  test('a failed migration stops the deploy', () => {
    const { sh, ran } = fake('main', 'migrations')
    expect(cli(['deploy'], {}, sh)).toBe(1)
    expect(ran).not.toContain('bunx wrangler deploy')
  })

  test('deploy refuses any branch but main', () => {
    const { sh, ran } = fake('main')
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'feature' }, sh)).toBe(1)
    expect(ran).toEqual([])
  })

  test('a staging deploy touches staging alone, and refuses a production build', () => {
    const env = { TARGET: 'staging', WORKERS_CI_BRANCH: 'main' }
    const { sh, ran } = fake('main', undefined, 'duality-town-staging')
    expect(cli(['deploy'], env, sh)).toBe(0)
    expect(ran).toEqual([
      'bunx wrangler d1 execute dh-shared-staging --remote --yes --env staging --command DROP TRIGGER IF EXISTS staging_table;',
      'bunx cf d1 migrations apply 477a909d-097f-42b8-aa77-7f9e5844d639 --dir migrations',
      expect.stringMatching(
        /^bunx wrangler d1 execute dh-shared-staging .* --file .*apps\/web\/staging\.sql$/
      ),
      'bunx wrangler deploy --env staging'
    ])
    const wrong = fake()
    expect(cli(['deploy'], env, wrong.sh)).toBe(1)
    expect(wrong.ran).toEqual([])
  })

  test('a staging bot registers no commands: they are the live bot’s', () => {
    const { sh, ran } = fake()
    const env = { TARGET: 'staging', DISCORD_CLIENT_ID: 'id', DISCORD_CLIENT_SECRET: 's' }
    expect(cli(['deploy-bot'], env, sh)).toBe(0)
    expect(ran).toEqual(['bunx wrangler deploy --env staging'])
  })

  test('an unknown command is a usage error', () => {
    expect(cli(['ship'], {}, fake().sh)).toBe(2)
  })
})
