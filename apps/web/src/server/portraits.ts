/**
 * Character artwork in R2 (`PORTRAITS`, the bucket `dh-portraits`), as
 * salvageunion.io's entity photos (SU-SRD `src/worker/photos.ts`).
 *
 *   - `POST /api/portraits/` → a signed-in player's picture, its body the
 *     file. The builder scales and re-encodes it first (`builder/portrait.ts`),
 *     so it arrives as a WebP or JPEG far under the ceiling; anything else is
 *     refused before it is stored. The answer is `{ key }`.
 *   - `GET /api/portraits/<key>/` → the file, cached for a year: a key is never
 *     reused, so a new picture is a new address.
 *
 * Nothing here writes a character: the sheet stores the key through the
 * character's own save. A file is deleted once its account no longer needs it
 * (`dropPortraits`): when a save replaces or removes the picture, when the
 * character is deleted, and when the account is. A file another of the
 * account's characters still names stays, and so does one another account
 * uploaded. A stale device that later saves an old key shows no picture (the
 * sheet's Artwork card falls back to "Add artwork"), not a broken one.
 */

import { reportError } from 'kithtown/worker/errors'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'

export const PORTRAITS_PATH = '/api/portraits'

/** The slice of an R2 binding this uses, so the tests can stand in for it. */
export type PortraitBucket = {
  put(
    key: string,
    value: ArrayBuffer,
    options: { httpMetadata: { contentType: string }; customMetadata: Record<string, string> },
  ): Promise<unknown>
  get(key: string): Promise<{
    body: ReadableStream
    httpMetadata?: { contentType?: string }
    httpEtag: string
  } | null>
}

/** The bucket with the calls clean-up needs too. */
export type PortraitStore = PortraitBucket & {
  head(key: string): Promise<{ customMetadata?: Record<string, string> } | null>
  delete(key: string): Promise<unknown>
}

/** The types a picture may be, each with the extension its key takes. */
const TYPES: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

/** The ceiling. The builder scales to 1200px first, which lands far under it. */
export const MAX_PORTRAIT_BYTES = 2 * 1024 * 1024

/** A key this route minted: a UUID and its type's extension, nothing a path could escape with. */
const KEY = /^[0-9a-f-]{36}\.(?:webp|jpg|png)$/

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Whether the file's first bytes are the type it claims, so nothing else is served as an image. */
export function looksLike(type: string, file: ArrayBuffer): boolean {
  const b = new Uint8Array(file.slice(0, 12))
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (type === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  if (type === 'image/png') return ascii(1, 4) === 'PNG' && b[0] === 0x89
  if (type === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
  return false
}

/** The answer for an `/api/portraits*` request, or `null` for a path that is not one. */
export async function handlePortraits(
  request: Request,
  bucket: PortraitBucket | undefined,
  who: (request: Request) => Promise<Identity | null>,
  newKey: () => string = () => crypto.randomUUID(),
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/(.)\/$/, '$1')
  if (path !== PORTRAITS_PATH && !path.startsWith(`${PORTRAITS_PATH}/`)) return null
  if (bucket === undefined) return json({ errorMessage: 'Artwork is not stored here' }, 503)

  if (path === PORTRAITS_PATH) {
    if (request.method !== 'POST') return null
    if (!sameOrigin(request, url)) return new Response('Forbidden', { status: 403 })
    const me = await who(request)
    if (me === null) return json({ errorMessage: 'Not signed in' }, 401)
    const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''
    const extension = TYPES[type]
    const declared = Number(request.headers.get('content-length') ?? '0')
    if (extension === undefined || declared > MAX_PORTRAIT_BYTES) return refused()
    const file = await request.arrayBuffer()
    if (file.byteLength === 0 || file.byteLength > MAX_PORTRAIT_BYTES || !looksLike(type, file))
      return refused()
    const key = `${newKey()}.${extension}`
    await bucket.put(key, file, {
      httpMetadata: { contentType: type },
      customMetadata: { account: me.accountId },
    })
    return json({ key })
  }

  const key = path.slice(PORTRAITS_PATH.length + 1)
  if (request.method !== 'GET' || !KEY.test(key)) return json({ errorMessage: 'Not found' }, 404)
  const object = await bucket.get(key)
  if (object === null) return json({ errorMessage: 'Not found' }, 404)
  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'cache-control': IMMUTABLE,
      'x-content-type-options': 'nosniff',
      etag: object.httpEtag,
    },
  })
}

function refused(): Response {
  return json({ errorMessage: 'Artwork must be a WebP, JPEG or PNG image under 2 MB' }, 415)
}

/** The uploaded picture a saved character body names, as a list of none or one key. */
export function portraitKeys(body: string | null | undefined): string[] {
  if (!body) return []
  try {
    const portrait = (JSON.parse(body) as { portrait?: { kind?: unknown; key?: unknown } | null })
      ?.portrait
    return portrait?.kind === 'upload' && typeof portrait.key === 'string' && KEY.test(portrait.key)
      ? [portrait.key]
      : []
  } catch {
    return []
  }
}

/**
 * Deletes each of `keys` that none of the account's characters still names and
 * that this account uploaded. A failure is swallowed: a file left behind costs
 * a little storage, and must never fail the save that let it go.
 */
export async function dropPortraits(
  sql: Sql,
  bucket: PortraitStore | undefined,
  accountId: string,
  keys: string[],
): Promise<void> {
  if (!bucket) return
  for (const key of new Set(keys)) {
    if (!KEY.test(key)) continue
    try {
      // A key is a UUID and an extension: nothing in it is a LIKE wildcard.
      const held = await sql.first<{ n: number }>(
        `select count(*) as n from characters
         where account_id = ? and deleted_at is null and body like ?`,
        accountId,
        `%${key}%`,
      )
      if ((held?.n ?? 0) > 0) continue
      const file = await bucket.head(key)
      if (file?.customMetadata?.account !== accountId) continue
      await bucket.delete(key)
    } catch (error) {
      // Left for a later save to try again; reported so a broken bucket is seen.
      reportError(error, { step: 'portrait-cleanup' })
    }
  }
}
