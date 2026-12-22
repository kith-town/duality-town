import { afterAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'

/** `tools/smoke-production.sh`, against a stand-in site: what it passes and what it catches. */
const ROOT = join(import.meta.dir, '..', '..')

let database = true
const site = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/health') return Response.json({ ok: true, configured: { site: true } })
    if (pathname === '/auth/session/') return new Response('{}', { status: 401 })
    if (pathname.startsWith('/api/sheets/'))
      return database
        ? new Response('This sheet is private, or not saved to an account', { status: 404 })
        : new Response('Internal error', { status: 500 })
    if (pathname.startsWith('/nope')) return new Response('Page not found', { status: 404 })
    return new Response('<h1>Bard</h1><astro-island></astro-island>')
  }
})
afterAll(() => site.stop(true))

async function smoke(at: string) {
  const proc = Bun.spawn(['bash', join(ROOT, 'tools', 'smoke-production.sh')], {
    env: { ...process.env, SITE: at, BOT: at, no_proxy: 'localhost' },
    stdout: 'pipe',
    stderr: 'pipe'
  })
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text()
  ])
  return { code: await proc.exited, out, err }
}

describe('the production smoke', () => {
  test('passes a site that answers', async () => {
    database = true
    const { code, err } = await smoke(`http://localhost:${site.port}`)
    expect(err).toBe('')
    expect(code).toBe(0)
  })

  test('fails when the pages load but the database does not answer', async () => {
    database = false
    const { code, out, err } = await smoke(`http://localhost:${site.port}`)
    expect(code).toBe(1)
    expect(err).toContain('FAIL the database answers: wanted 404, got 500')
    // Every other check still ran.
    expect(out).toContain('ok   Discord bot (200)')
  })

  test('an unreachable site fails every check as 000', async () => {
    const { code, out, err } = await smoke('http://localhost:1')
    expect(code).toBe(1)
    expect(out).not.toContain('ok ')
    expect(err).toContain('FAIL home: wanted 200, got 000')
  })

  test('the schedule runs it, and its report judges it', async () => {
    const text = await Bun.file(join(ROOT, '.github', 'workflows', 'smoke.yml')).text()
    const { jobs } = Bun.YAML.parse(text) as { jobs: Record<string, { needs?: string[] }> }
    expect(text).toContain('run: bash tools/smoke-production.sh')
    expect(jobs.report?.needs).toEqual(['production'])
  })
})
