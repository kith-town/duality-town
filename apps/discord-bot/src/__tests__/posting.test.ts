import { expect, test } from 'bun:test'
import { PermissionFlagsBits as P } from 'discord-api-types/v10'
import { canPost } from '../posting'

const discord = (status: number, body: object = { type: 0 }) =>
  (async () => Response.json(body, { status })) as unknown as typeof fetch
const NO_ACCESS = { code: 50001, message: 'Missing Access' }
const may = (...bits: bigint[]) => String(bits.reduce((a, b) => a | b, 0n))
const BOTH = may(P.ViewChannel, P.SendMessages)

test('a bot that is not in the server, or may not send there, cannot post', async () => {
  expect(await canPost('t', '1', BOTH, discord(403, NO_ACCESS))).toBe('no')
  expect(await canPost('t', '1', BOTH, discord(404, { code: 10003 }))).toBe('no')
  expect(await canPost('t', '1', may(P.ViewChannel), discord(200))).toBe('no')
  expect(await canPost('t', '1', BOTH, discord(200, { type: 11 })), 'a thread').toBe('no')
  expect(await canPost('t', '1', BOTH, discord(200))).toBe('yes')
  expect(await canPost('t', '1', may(P.Administrator), discord(200))).toBe('yes')
})

test('it does not blame the server when Discord did not say, or no good token is set', async () => {
  expect(await canPost(undefined, '1', BOTH, discord(200))).toBe('unset')
  expect(await canPost('t', '1', BOTH, discord(401, { code: 0 }))).toBe('unset')
  expect(await canPost('t', '1', BOTH, discord(429))).toBe('unknown')
  expect(await canPost('t', '1', BOTH, discord(403, [])), 'refused at the edge').toBe('unknown')
  const down = (async () => Promise.reject(new Error('down'))) as unknown as typeof fetch
  expect(await canPost('t', '1', BOTH, down)).toBe('unknown')
})
