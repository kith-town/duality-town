import { describe, expect, test } from 'bun:test'
import worker from '../worker'
import { keyPair, sign } from './signing'

describe('the Worker', async () => {
  const keys = await keyPair()
  const env = { DISCORD_APPLICATION_ID: 'app', DISCORD_PUBLIC_KEY: keys.publicHex }
  const post = async (body: string, signature?: string) => {
    const ts = String(Math.floor(Date.now() / 1000))
    return worker.fetch(
      new Request('https://bot.example/', {
        method: 'POST',
        body,
        headers: {
          'x-signature-ed25519': signature ?? (await sign(keys, ts, body)),
          'x-signature-timestamp': ts,
        },
      }),
      env,
    )
  }

  test('answers a signed ping with a pong', async () => {
    const res = await post('{"type":1}')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ type: 1 })
  })

  test('refuses a bad signature with 401, as Discord checks', async () => {
    expect((await post('{"type":1}', '00'.repeat(64))).status).toBe(401)
  })

  test('health says what is configured', async () => {
    const res = await worker.fetch(new Request('https://bot.example/health'), {
      ...env,
      DISCORD_PUBLIC_KEY: '',
    })
    expect(res.status).toBe(503)
  })
})
