import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import botConfig from '../../apps/discord-bot/cloudflare.config'
import webConfig from '../../apps/web/cloudflare.config'
import { cli, DATABASE, PRESET, type Shell } from '../workers-builds'

const SQL = readFileSync(resolve(import.meta.dir, '../../apps/web/staging.sql'), 'utf8')

/** A shell that records what would run, on a repo checked out at `branch`. */
function fake(branch = 'main', fail?: string, suffix = '') {
  const ran: string[] = []
  const sh: Shell = {
    run(cmd) {
      ran.push(cmd.join(' '))
      if (fail && cmd.join(' ').includes(fail)) throw new Error(`${fail} failed`)
    },
    read: cmd => (cmd.includes('--abbrev-ref') ? `${branch}\n` : 'abc123\n'),
    file: path => {
      if (!path.endsWith('worker.config.json')) return SQL
      const name = path.includes('discord-bot') ? 'duality-discord-bot' : 'duality-town'
      return JSON.stringify({ name: `${name}${suffix}` })
    }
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
      'bunx kithtown gates carry-assets .cloudflare/output/v1/workers/default/assets --site=https://duality.town --prefix=/_astro/',
      'bunx cf deploy --prebuilt --force'
    ])
  })

  test('each mode builds the Worker the deploy checks for, and binds the database it migrates', () => {
    const { site, bot } = PRESET
    const worker = (config: typeof webConfig | typeof botConfig, mode: string) =>
      config({ mode, isPreview: false }).worker
    for (const [mode, siteName, botName] of [
      ['production', site.worker, bot?.worker],
      ['staging', site.staging?.worker, bot?.stagingWorker]
    ] as const) {
      expect(worker(webConfig, mode).name).toBe(siteName ?? '')
      expect(worker(botConfig, mode).name).toBe(botName ?? '')
      expect(worker(webConfig, mode).env).toMatchObject({ SHARED: { id: DATABASE[mode] } })
    }
    for (const config of [webConfig, botConfig])
      expect(() => worker(config, 'stagign')).toThrow("'stagign' is no mode")
  })

  test('deploy-bot ships the bot, and registers commands only with the Discord client', () => {
    const { sh, ran } = fake()
    expect(cli(['deploy-bot'], { WRANGLER_CI_OVERRIDE_NAME: 'duality-discord-bot' }, sh)).toBe(0)
    expect(ran).toEqual(['bunx cf build --mode production', 'bunx cf deploy --prebuilt --force'])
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
    expect(ran).toEqual([expect.stringContaining('bunx cf d1 migrations apply')])
  })

  test('deploy refuses any branch but main', () => {
    const { sh, ran } = fake('main')
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'feature' }, sh)).toBe(1)
    expect(ran).toEqual([])
  })

  test('a staging deploy touches staging alone, and refuses a production build', () => {
    const env = { TARGET: 'staging', WORKERS_CI_BRANCH: 'main' }
    const { sh, ran } = fake('main', undefined, '-staging')
    expect(cli(['deploy'], env, sh)).toBe(0)
    expect(ran).toEqual([
      `bunx cf d1 query ${DATABASE.staging} --sql=DROP TRIGGER IF EXISTS staging_table;`,
      `bunx cf d1 migrations apply ${DATABASE.staging} --dir migrations`,
      `bunx cf d1 query ${DATABASE.staging} --sql=${SQL}`,
      'bunx kithtown gates carry-assets .cloudflare/output/v1/workers/default/assets --site=https://staging.duality.town --prefix=/_astro/',
      'bunx cf deploy --prebuilt --force'
    ])
    const wrong = fake()
    expect(cli(['deploy'], env, wrong.sh)).toBe(1)
    expect(wrong.ran).toEqual([])
  })

  test('a staging bot registers no commands: they are the live bot’s', () => {
    const { sh, ran } = fake('main', undefined, '-staging')
    const env = { TARGET: 'staging', DISCORD_CLIENT_ID: 'id', DISCORD_CLIENT_SECRET: 's' }
    expect(cli(['deploy-bot'], env, sh)).toBe(0)
    expect(ran).toEqual(['bunx cf build --mode staging', 'bunx cf deploy --prebuilt --force'])
  })

  test('an unknown command is a usage error', () => {
    expect(cli(['ship'], {}, fake().sh)).toBe(2)
  })
})
