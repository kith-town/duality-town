/**
 * Committed `*.op.env` files hold only 1Password references (as SU-SRD's
 * op-env-files test).
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dir, '..', '..')
const REF = /^op:\/\/DualityTown\/[^/\s]+\/[^/\s]+$/

function entries(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    out[line.slice(0, eq)] = line.slice(eq + 1)
  }
  return out
}

const files = readdirSync(join(root, 'ops')).filter((f) => f.endsWith('.op.env'))

describe('op.env files', () => {
  test('there is a production file', () => {
    expect(files).toContain('production.op.env')
  })

  for (const file of files) {
    test(`${file} holds only DualityTown references`, () => {
      const env = entries(readFileSync(join(root, 'ops', file), 'utf8'))
      expect(Object.keys(env).length).toBeGreaterThan(0)
      for (const [key, value] of Object.entries(env))
        expect([key, value]).toEqual([key, expect.stringMatching(REF)])
    })
  }
})
