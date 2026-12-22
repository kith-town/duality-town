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
 * uploaded. The checks, naming, serving and clean-up are the kit's
 * (`kithtown/worker/photos`), shared with salvageunion.io. A stale device that later saves an old key shows no picture (the
 * sheet's Artwork card falls back to "Add artwork"), not a broken one.
 */

import {
  dropPhotos,
  newPhotoKey,
  PHOTO_KEY,
  type PhotoBucket,
  type PhotoStore,
  putPhoto,
  readPhoto,
  servePhoto
} from 'kithtown/worker/photos'
import { isForAnother } from '../lib/auth/paths'
import { type Identity, json, sameOrigin } from './auth/index'
import type { Sql } from './db'

export { looksLike } from 'kithtown/worker/photos'

export const PORTRAITS_PATH = '/api/portraits'

/** The slice of an R2 binding this uses, so the tests can stand in for it. */
export type PortraitBucket = PhotoBucket

/** The bucket with the calls clean-up needs too. */
export type PortraitStore = PhotoStore

/** The ceiling. The builder scales to 1200px first, which lands far under it. */
export const MAX_PORTRAIT_BYTES = 2 * 1024 * 1024

/**
 * Who uploaded a file: `owner` on files the kit stored, `account` on the ones
 * stored before it.
 */
const OWNER_FIELDS = ['owner', 'account'] as const

/** The answer for an `/api/portraits*` request, or `null` for a path that is not one. */
export async function handlePortraits(
  request: Request,
  bucket: PortraitBucket | undefined,
  who: (request: Request) => Promise<Identity | null>,
  newKey: () => string = () => crypto.randomUUID()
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
    if (isForAnother(request, me.accountId))
      return json({ errorMessage: 'Another account is signed in' }, 409)
    const photo = await readPhoto(request, MAX_PORTRAIT_BYTES)
    if (photo === null) return refused()
    const key = newPhotoKey(photo, newKey)
    await putPhoto(bucket, key, photo, me.accountId)
    return json({ key })
  }

  const key = path.slice(PORTRAITS_PATH.length + 1)
  if (request.method !== 'GET' || !PHOTO_KEY.test(key))
    return json({ errorMessage: 'Not found' }, 404)
  return (await servePhoto(bucket, key)) ?? json({ errorMessage: 'Not found' }, 404)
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
    return portrait?.kind === 'upload' &&
      typeof portrait.key === 'string' &&
      PHOTO_KEY.test(portrait.key)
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
  keys: string[]
): Promise<void> {
  await dropPhotos({
    bucket,
    owner: accountId,
    keys,
    ownerFields: OWNER_FIELDS,
    // A key is a UUID and an extension: nothing in it is a LIKE wildcard.
    held: async key =>
      ((
        await sql.first<{ n: number }>(
          `select count(*) as n from characters
           where account_id = ? and deleted_at is null and body like ?`,
          accountId,
          `%${key}%`
        )
      )?.n ?? 0) > 0
  })
}
