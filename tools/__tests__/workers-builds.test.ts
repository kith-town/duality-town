import { describe, expect, test } from 'bun:test'
import { cli, type Shell } from '../workers-builds'

/** A shell that records what would run, on a repo checked out at `branch`. */
function fake(branch = 'main', fail?: string) {
  const ran: string[] = []
  const sh: Shell = {
    run(cmd) {
      ran.push(cmd.join(' '))
      if (fail && cmd.join(' ').includes(fail)) throw new Error(`${fail} failed`)
    },
    read: (cmd) => (cmd.includes('--abbrev-ref') ? `${branch}\n` : 'abc123\n'),
    file: () => '',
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
      file: () => '',
    }
    expect(cli(['build'], { WORKERS_CI_COMMIT_SHA: '0123456789abcdef' }, sh)).toBe(0)
    expect(envs).toEqual([{ PUBLIC_COMMIT_REF: '0123456789ab' }])
  })

  test('build reads the commit from git without its newline when Workers Builds names none', () => {
    const envs: unknown[] = []
    const sh: Shell = {
      run: (_cmd, opts) => void envs.push(opts?.env),
      read: () => '0123456789abcdef\n',
      file: () => '',
    }
    expect(cli(['build'], {}, sh)).toBe(0)
    expect(envs).toEqual([{ PUBLIC_COMMIT_REF: '0123456789ab' }])
  })

  test('deploy migrates the shared database before it ships the site, and ships nothing else', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran).toEqual([
      'bunx wrangler d1 migrations apply dh-shared --remote',
      'bunx wrangler deploy',
    ])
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

  test('an unknown command is a usage error', () => {
    expect(cli(['ship'], {}, fake().sh)).toBe(2)
  })
})
