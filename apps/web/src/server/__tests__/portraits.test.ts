import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import {
  handlePortraits,
  looksLike,
  MAX_PORTRAIT_BYTES,
  PORTRAITS_PATH,
  type PortraitBucket,
} from '../portraits'

/** Character artwork in R2 (`src/server/portraits.ts`). */

const ORIGIN = 'https://duality.town'
const RAE: Identity = {
  accountId: 'acct-rae',
  discordId: '1',
  name: 'Rae',
  avatarUrl: null,
  admin: false,
}
const KEY = '00000000-0000-4000-8000-000000000001'

const WEBP = new Uint8Array([
  ...new TextEncoder().encode('RIFF'),
  1,
  0,
  0,
  0,
  ...new TextEncoder().encode('WEBPVP8 '),
])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])

function memoryBucket() {
  const files = new Map<
    string,
    { body: Uint8Array<ArrayBuffer>; type: string; meta: Record<string, string> }
  >()
  const bucket: PortraitBucket = {
    async put(key, value, options) {
      files.set(key, {
        body: new Uint8Array(value),
        type: options.httpMetadata.contentType,
        meta: options.customMetadata,
      })
    },
    async get(key) {
      const f = files.get(key)
      if (!f) return null
      return {
        body: new Response(f.body).body as ReadableStream,
        httpMetadata: { contentType: f.type },
        httpEtag: '"e"',
      }
    },
  }
  return { bucket, files }
}

function setup(bucket: PortraitBucket | undefined) {
  return async (
    who: Identity | null,
    method: string,
    path = '/',
    body?: Uint8Array<ArrayBuffer>,
    headers: Record<string, string> = {},
  ) => {
    const res = await handlePortraits(
      new Request(`${ORIGIN}${PORTRAITS_PATH}${path}`, {
        method,
        headers: { origin: ORIGIN, ...headers },
        body,
      }),
      bucket,
      async () => who,
      () => KEY,
    )
    if (res === null) throw new Error('no answer')
    return res
  }
}

describe('character artwork', () => {
  it('is stored for a signed-in player and served back by its key', async () => {
    const { bucket, files } = memoryBucket()
    const call = setup(bucket)
    const res = await call(RAE, 'POST', '/', WEBP, { 'content-type': 'image/webp' })
    expect(res.status).toBe(200)
    expect((await res.json()) as { key: string }).toEqual({ key: `${KEY}.webp` })
    expect(files.get(`${KEY}.webp`)?.meta).toEqual({ account: 'acct-rae' })

    const got = await call(null, 'GET', `/${KEY}.webp/`)
    expect(got.status).toBe(200)
    expect(got.headers.get('content-type')).toBe('image/webp')
    expect(got.headers.get('cache-control')).toContain('immutable')
    expect(got.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(WEBP)
  })

  it('is nobody’s to upload without a session, or from another site', async () => {
    const call = setup(memoryBucket().bucket)
    expect((await call(null, 'POST', '/', JPEG, { 'content-type': 'image/jpeg' })).status).toBe(401)
    expect(
      (
        await call(RAE, 'POST', '/', JPEG, {
          'content-type': 'image/jpeg',
          origin: 'https://evil.example',
        })
      ).status,
    ).toBe(403)
  })

  it('refuses what is not a picture, or is too large', async () => {
    const call = setup(memoryBucket().bucket)
    const html = new TextEncoder().encode('<script>alert(1)</script>')
    expect((await call(RAE, 'POST', '/', html, { 'content-type': 'text/html' })).status).toBe(415)
    // Claims to be a picture, is not one.
    expect((await call(RAE, 'POST', '/', html, { 'content-type': 'image/png' })).status).toBe(415)
    const big = new Uint8Array(MAX_PORTRAIT_BYTES + 1)
    big.set(JPEG)
    expect((await call(RAE, 'POST', '/', big, { 'content-type': 'image/jpeg' })).status).toBe(415)
    expect(
      (await call(RAE, 'POST', '/', new Uint8Array(), { 'content-type': 'image/jpeg' })).status,
    ).toBe(415)
  })

  it('answers 404 for a key it never minted, and 503 with no bucket', async () => {
    const call = setup(memoryBucket().bucket)
    expect((await call(null, 'GET', '/..%2Fsecrets/')).status).toBe(404)
    expect((await call(null, 'GET', `/${KEY}.webp/`)).status).toBe(404)
    expect(
      (await setup(undefined)(RAE, 'POST', '/', JPEG, { 'content-type': 'image/jpeg' })).status,
    ).toBe(503)
  })

  it('reads a file’s first bytes for its type', () => {
    expect(looksLike('image/webp', WEBP.buffer)).toBe(true)
    expect(looksLike('image/jpeg', JPEG.buffer)).toBe(true)
    expect(looksLike('image/png', JPEG.buffer)).toBe(false)
    expect(looksLike('image/gif', JPEG.buffer)).toBe(false)
  })
})
