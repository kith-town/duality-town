/**
 * A character's artwork: prepared in the browser, then kept where the
 * character is kept.
 *
 *   - Signed in, the file goes to the account's storage (`POST /api/portraits/`,
 *     `server/portraits.ts`, R2) and the character holds its key, so every
 *     device that syncs the character shows it.
 *   - Signed out (or when the upload route is not there), a smaller copy is
 *     kept in this browser's localStorage beside the character, never inside
 *     it: the character body stays a few kilobytes and syncs as before. At the
 *     next sign-in `sync.ts` uploads it and swaps in the key.
 *
 * Every picture is scaled and re-encoded here first, as on salvageunion.io: a
 * phone photo is several megabytes and 4000px wide, the sheet shows a few
 * hundred pixels, and re-encoding drops the EXIF block (location included)
 * a camera writes into the original.
 */
import { FOR_ACCOUNT } from '../lib/auth/paths'
import { sessionState } from '../lib/auth/session'
import type { Character, Portrait } from './character'

/** The longest edge a picture in the account keeps. */
export const UPLOAD_EDGE = 1200
/** The longest edge a picture kept in this browser keeps: localStorage holds about 5 MB in all. */
export const LOCAL_EDGE = 900
const QUALITY = 0.85
const LOCAL_QUALITY = 0.8

export const PORTRAITS_API = '/api/portraits/'
const LOCAL_PREFIX = 'duality.portrait.'

/** A picture the player can fix, in words for them. */
export class PortraitRefused extends Error {
  override name = 'PortraitRefused'
}

/** The size a `width` × `height` image scales to so its longest edge fits `max`. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Scale a picked file and re-encode it: WebP where the browser can write it,
 * JPEG where it cannot (Safari's canvas writes PNG for a type it does not
 * know rather than failing, so the result's type is checked, not assumed).
 */
export async function shrink(file: Blob, edge: number, quality = QUALITY): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new PortraitRefused('That file is not an image this browser can read.')
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, edge)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new PortraitRefused('This browser cannot prepare the picture.')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const encode = (type: string) =>
    new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
  const webp = await encode('image/webp')
  if (webp?.type === 'image/webp') return webp
  const jpeg = await encode('image/jpeg')
  if (!jpeg) throw new PortraitRefused('This browser cannot prepare the picture.')
  return jpeg
}

/* ---- This browser's copy ---- */

export function readLocal(id: string): string | null {
  try {
    return localStorage.getItem(LOCAL_PREFIX + id)
  } catch {
    return null
  }
}

export function writeLocal(id: string, dataUrl: string) {
  try {
    localStorage.setItem(LOCAL_PREFIX + id, dataUrl)
  } catch {
    throw new PortraitRefused(
      'This browser has no room left for the picture. Sign in to keep artwork in your account.'
    )
  }
}

function removeLocal(id: string) {
  try {
    localStorage.removeItem(LOCAL_PREFIX + id)
  } catch {
    // Storage is blocked: there was nothing kept.
  }
}

export function forgetLocal(id: string) {
  // A picture still being prepared for it is for nobody now (`keep`).
  keeping.delete(id)
  removeLocal(id)
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/* ---- The account's copy ---- */

/** Thrown when the account cannot take the picture right now: it is kept in this browser instead. */
class Unavailable extends Error {}

/** Upload one prepared picture; the answer is its key. */
export async function upload(blob: Blob): Promise<string> {
  const s = sessionState()
  let res: Response
  try {
    res = await fetch(PORTRAITS_API, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': blob.type,
        ...(s.status === 'signedIn' && { [FOR_ACCOUNT]: s.account.account })
      },
      body: blob
    })
  } catch {
    throw new Unavailable()
  }
  if (res.status === 415)
    throw new PortraitRefused('Artwork must be a WebP, JPEG or PNG image under 2 MB.')
  if (res.status === 401 || res.status === 503 || !res.ok) throw new Unavailable()
  const { key } = (await res.json()) as { key?: unknown }
  if (typeof key !== 'string') throw new Unavailable()
  return key
}

/** Pictures being prepared or uploaded, by character. */
const keeping = new Map<string, Promise<Portrait>>()

export const isKeeping = (id: string): boolean => keeping.has(id)

/** Every picture being kept now has been, or could not be; its character holds the answer. */
export async function keepingDone(): Promise<void> {
  await Promise.allSettled(keeping.values())
  // The caller of `keep` stores the answer on the character just after it lands.
  await new Promise(resolve => setTimeout(resolve, 0))
}

/**
 * Prepare a picked file and keep it: in the account when signed in, else (or
 * when the account cannot take it) in this browser. The answer is what the
 * character stores; the caller saves it like any other field.
 */
export function keep(id: string, file: File, signedIn: boolean): Promise<Portrait> {
  const run: Promise<Portrait> = keepNow(id, file, signedIn, () => keeping.get(id) === run).finally(
    () => {
      if (keeping.get(id) === run) keeping.delete(id)
    }
  )
  keeping.set(id, run)
  return run
}

async function keepNow(
  id: string,
  file: File,
  signedIn: boolean,
  wanted: () => boolean
): Promise<Portrait> {
  if (signedIn) {
    try {
      const key = await upload(await shrink(file, UPLOAD_EDGE))
      if (wanted()) removeLocal(id)
      return { kind: 'upload', key }
    } catch (err) {
      if (!(err instanceof Unavailable)) throw err
    }
  }
  const small = await dataUrl(await shrink(file, LOCAL_EDGE, LOCAL_QUALITY))
  // Signed out, or the character deleted, meanwhile: nothing is left behind here.
  if (!wanted()) throw new PortraitRefused('That character is no longer in this browser.')
  writeLocal(id, small)
  return { kind: 'local' }
}

/** Where the sheet loads a character's picture from, or null for none on this device. */
export function portraitSrc(c: Pick<Character, 'id' | 'portrait'>): string | null {
  if (!c.portrait) return null
  if (c.portrait.kind === 'upload') return `${PORTRAITS_API}${c.portrait.key}/`
  return readLocal(c.id)
}

/**
 * A stored `data:` URL as a Blob. Decoded here, not fetched: the site's CSP (connect-src) lets
 * `fetch` reach no `data:` URL.
 */
export function blobOf(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const head = dataUrl.slice(5, comma)
  const body = dataUrl.slice(comma + 1)
  const type = head.replace(/;base64$/, '')
  if (!head.endsWith(';base64')) return new Blob([decodeURIComponent(body)], { type })
  const bytes = Uint8Array.from(atob(body), ch => ch.charCodeAt(0))
  return new Blob([bytes], { type })
}

/**
 * After a sign-in: upload every picture this browser holds for a character.
 * Each key is handed over as it lands, before the local copy goes, so the
 * character always names a picture that exists. One that fails stays local and
 * is tried again at the next sign-in.
 */
export async function uploadLocal(
  list: Character[],
  landed: (id: string, portrait: Portrait) => void
): Promise<void> {
  for (const c of list) {
    if (c.portrait?.kind !== 'local') continue
    const data = readLocal(c.id)
    if (!data) continue
    try {
      landed(c.id, { kind: 'upload', key: await upload(blobOf(data)) })
      removeLocal(c.id)
    } catch {
      // Kept here; the next sign-in tries again.
    }
  }
}
