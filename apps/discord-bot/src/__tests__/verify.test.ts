import { describe, expect, test } from 'bun:test'
import { isValidDiscordRequest } from '../verify'
import { keyPair, sign } from './signing'

describe('signature verification', async () => {
  const keys = await keyPair()
  const now = Date.now()
  const ts = String(Math.floor(now / 1000))
  const body = '{"type":1}'

  test('a body signed with the key is accepted', async () => {
    expect(
      await isValidDiscordRequest(body, await sign(keys, ts, body), ts, keys.publicHex, now),
    ).toBe(true)
  })

  test('a changed body, a stale timestamp or no key is refused', async () => {
    const sig = await sign(keys, ts, body)
    expect(await isValidDiscordRequest('{"type":2}', sig, ts, keys.publicHex, now)).toBe(false)
    expect(await isValidDiscordRequest(body, sig, ts, keys.publicHex, now + 10 * 60_000)).toBe(
      false,
    )
    expect(await isValidDiscordRequest(body, sig, ts, '', now)).toBe(false)
    expect(await isValidDiscordRequest(body, null, ts, keys.publicHex, now)).toBe(false)
  })
})
