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
    read: (cmd) => (cmd.includes('--abbrev-ref') ? branch : 'abc123'),
  }
  return { sh, ran }
}

describe('workers-builds', () => {
  test('build builds the site', () => {
    const { sh, ran } = fake()
    expect(cli(['build'], {}, sh)).toBe(0)
    expect(ran).toEqual(['bun --filter web build'])
  })

  test('deploy migrates the shared database before it ships the Workers', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran).toEqual([
      'bunx wrangler d1 migrations apply dh-shared --remote',
      'bunx wrangler deploy',
      'bunx wrangler deploy',
    ])
  })

  test('deploy registers the bot’s commands only when the build holds the Discord client', () => {
    const { sh, ran } = fake()
    const env = { WORKERS_CI_BRANCH: 'main', DISCORD_CLIENT_ID: 'id', DISCORD_CLIENT_SECRET: 's' }
    expect(cli(['deploy'], env, sh)).toBe(0)
    expect(ran.at(-1)).toBe('bun run register')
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
