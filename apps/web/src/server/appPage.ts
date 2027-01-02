/**
 * Every address inside the two apps (`/build/c/<id>/`, `/campaigns/g/<id>/`, … `lib/router.ts`) is
 * answered with that app's one page, so a reload or a pasted link opens the same view. The page's
 * title, description and preview image are rewritten for what the address names, because chat
 * apps read them without running scripts:
 *
 *   - a character's sheet (`/build/c/<id>/…`): their name and
 *     class, their level and heritage, and their artwork, else their class's image drawn at build
 *     (`/og/character/<class>.png`). A private character, or one never saved to an account, keeps
 *     the Builder's own preview.
 *   - a campaign (`/campaigns/g/<id>/…` once its GM has opened it to players,
 *     `/campaigns/t/<table>/…`): its name, its GM and how many play, with the campaign image
 *     (`/og/campaign.png`); its invite (`/campaigns/join/<invite>/`): who invites you to what, with
 *     the invite image. Nothing else of a campaign leaves its GM.
 *
 * A player's sheet inside a campaign (`/campaigns/g/<id>/pc/<account>/`, `/campaigns/t/<table>/pc/
 * <account>/`) is the campaign's view of it, for its GM and players. Anyone else who opens that
 * address, a chat app included, is sent on to the character's own sheet (`/build/c/<id>/`), which
 * shows it read-only unless its player made it private.
 *
 * Images are never drawn here: every one is drawn at build (`src/og/`).
 */
import ancestries from 'daggerheart-reference/data/ancestries.json'
import classes from 'daggerheart-reference/data/classes.json'
import communities from 'daggerheart-reference/data/communities.json'
import playtestClasses from 'daggerheart-reference/data/playtest/classes.json'
import playtestSubclasses from 'daggerheart-reference/data/playtest/subclasses.json'
import subclasses from 'daggerheart-reference/data/subclasses.json'
import { ogPath } from '../og/preview'
import type { Sql } from './db'
import { notAway } from './kithAway'
import { PORTRAITS_PATH } from './portraits'
import { type PublicCharacter, publicCharacter } from './sheets'
import type { TableRooms } from './tables'

const attr = (s: string) =>
  s.replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c
  )

export interface Meta {
  title: string
  description: string
  /** A path on this site, or an absolute URL. */
  image: string
  /** True for one of the site's own 1200×630 previews; false for artwork of any size. */
  sized: boolean
}

const names = (list: { slug: string; name: string }[]) =>
  new Map(list.map(e => [e.slug, e.name] as const))
const CLASS = names([...classes, ...playtestClasses])
const SUBCLASS = names([...subclasses, ...playtestSubclasses])
const ANCESTRY = names(ancestries)
const COMMUNITY = names(communities)

/** The app an address is inside, and its parts after the app's base; null for the bases. */
export function appAddress(
  pathname: string
): { app: 'build' | 'campaigns'; parts: string[] } | null {
  const m = /^\/(build|campaigns)\/(.+)$/.exec(pathname)
  if (!m) return null
  const parts = (m[2] as string).split('/').filter(Boolean)
  return parts.length ? { app: m[1] as 'build' | 'campaigns', parts } : null
}

export function characterMeta(c: PublicCharacter): Meta {
  const name = c.name?.trim() || 'Unnamed character'
  const cls = (c.class && CLASS.get(c.class)) || null
  const sub = (c.subclass && SUBCLASS.get(c.subclass)) || null
  const ancestry = (c.ancestry && ANCESTRY.get(c.ancestry)) || null
  const community = (c.community && COMMUNITY.get(c.community)) || null
  const level = 1 + (Array.isArray(c.levels) ? c.levels.length : 0)
  const heritage = [community, ancestry].filter(Boolean).join(' ')
  const what = [[`Level ${level}`, cls].filter(Boolean).join(' '), sub, heritage]
    .filter(Boolean)
    .join(', ')
  const key = c.portrait?.kind === 'upload' ? c.portrait.key : undefined
  return {
    title: cls ? `${name}, ${cls} · Duality.town` : `${name} · Duality.town`,
    description: `${what}. A Daggerheart™ Compatible character sheet on Duality.town.`,
    ...(key
      ? { image: `${PORTRAITS_PATH}/${encodeURIComponent(key)}/`, sized: false }
      : {
          image: ogPath('character', c.class && CLASS.has(c.class) ? c.class : undefined),
          sized: true
        })
  }
}

export function campaignMeta(
  t: { name: string; gm_name: string; players: number },
  invite = false
): Meta {
  const name = t.name.trim() || 'Untitled campaign'
  const gm = t.gm_name.trim() || 'Your GM'
  if (invite)
    return {
      title: `Join ${name} · Duality.town`,
      description: `${gm} invited you to play in ${name}. Sign in and bring a character from the Builder.`,
      image: ogPath('invite'),
      sized: true
    }
  const party =
    t.players === 0
      ? 'No players have joined yet.'
      : `${t.players} ${t.players === 1 ? 'player' : 'players'} at the table.`
  return {
    title: `${name} · Duality.town`,
    description: `A Daggerheart™ Compatible campaign run by ${gm}. ${party}`,
    image: ogPath('campaign'),
    sized: true
  }
}

const TABLE = `select t.name, t.gm_name,
  (select count(*) from table_seats s where s.table_id = t.id) as players
  from live_tables t`

/** What the address names, for its preview, or null to keep the app's own. */
export async function appMeta(sql: Sql, pathname: string): Promise<Meta | null> {
  const at = appAddress(pathname)
  if (!at) return null
  const [kind, id] = at.parts
  if (!id) return null
  type T = { name: string; gm_name: string; players: number }
  if (at.app === 'build') {
    const c = kind === 'c' ? await publicCharacter(sql, id) : null
    return c && characterMeta(c)
  }
  // A campaign by its own id is named only once a player sits in it: until then it is the GM's
  // alone. Several GMs may use the same short id; the newest table is read.
  const t =
    kind === 't'
      ? await sql.first<T>(`${TABLE} where t.id = ? and ${notAway('t')}`, id)
      : kind === 'join'
        ? await sql.first<T>(
            `${TABLE} where (t.invite = ?1 or exists (select 1 from kith_campaigns k
                 where k.id = t.id and k.link is not null and k.invite = ?1)) and ${notAway('t')}`,
            id
          )
        : kind === 'g'
          ? await sql.first<T>(
              `${TABLE} where t.campaign_id = ? and ${notAway('t')}
                 and exists (select 1 from table_seats s where s.table_id = t.id) order by t.created_at desc limit 1`,
              id
            )
          : null
  return t && campaignMeta(t, kind === 'join')
}

/** The app's page with `meta` written into its title, description and preview tags. */
export function withMeta(html: string, meta: Meta, url: URL): string {
  const image = new URL(meta.image, url.origin).href
  const t = attr(meta.title)
  const d = attr(meta.description)
  const tag = (attribute: 'name' | 'property', key: string, value: string) =>
    `<meta ${attribute}="${key}" content="${value}">`
  const set = (out: string, attribute: 'name' | 'property', key: string, value: string | null) =>
    out.replace(
      new RegExp(`<meta ${attribute}="${key.replace(/[.:]/g, '\\$&')}" content="[^"]*">`),
      value === null ? '' : tag(attribute, key, value)
    )
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
    // The app's own address: this page is another one, and is kept out of search engines.
    .replace(/<link rel="canonical"[^>]*>/, '')
  out = set(out, 'name', 'description', d)
  out = set(out, 'property', 'og:title', t)
  out = set(out, 'property', 'og:description', d)
  out = set(out, 'property', 'og:image', attr(image))
  out = set(out, 'property', 'og:image:alt', t)
  for (const key of ['og:image:type', 'og:image:width', 'og:image:height'])
    if (!meta.sized) out = set(out, 'property', key, null)
  // Someone's sheet or campaign is theirs, not the site's: kept out of search engines.
  return out.replace(
    '<meta property="og:site_name"',
    `<meta name="robots" content="noindex">${tag('property', 'og:url', attr(url.href))}<meta property="og:site_name"`
  )
}

/** Who is asking, and the rooms that know who sits where: for a seat's address. */
export type Seats = {
  who: (request: Request) => Promise<string | null>
  rooms: TableRooms
}

/**
 * Where a seat's address sends someone outside the campaign: the character's own sheet, or null
 * to answer the campaign's page (an insider, an empty seat, not a seat's address).
 */
export async function seatRedirect(
  sql: Sql,
  request: Request,
  parts: string[],
  seats: Seats
): Promise<string | null> {
  const [kind, id, pc, account] = parts
  if ((kind !== 'g' && kind !== 't') || !id || pc !== 'pc' || !account) return null
  const table = await sql.first<{ id: string; owner_id: string }>(
    kind === 't'
      ? `select id, owner_id from live_tables t where id = ? and ${notAway('t')}`
      : `select id, owner_id from live_tables t where campaign_id = ? and ${notAway('t')}
         order by created_at desc limit 1`,
    id
  )
  if (!table) return null
  const me = await seats.who(request)
  if (me === table.owner_id) return null
  if (me) {
    const seated = await sql.first<{ n: number }>(
      'select 1 as n from table_seats where table_id = ? and account_id = ?',
      table.id,
      me
    )
    if (seated) return null
  }
  const character = (await seats.rooms(table.id).characterOf(account)) as string | null
  return character ? `/build/c/${encodeURIComponent(character)}/` : null
}

/**
 * The answer for a read of an address inside an app, or null for any other request. `page` fetches
 * the app's own page (`/build/` or `/campaigns/`) from the static assets.
 */
export async function appPage(
  request: Request,
  sql: Sql,
  page: (path: string) => Promise<Response>,
  seats?: Seats
): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const url = new URL(request.url)
  const at = appAddress(url.pathname)
  if (!at) return null
  if (at.app === 'campaigns' && seats) {
    const to = await seatRedirect(sql, request, at.parts, seats).catch(() => null)
    if (to)
      return new Response(null, {
        status: 302,
        headers: { location: new URL(to, url.origin).href, 'cache-control': 'no-store' }
      })
  }
  const shell = await page(`/${at.app}/`)
  if (!shell.ok) return shell
  const meta = await appMeta(sql, url.pathname).catch(() => null)
  const html = await shell.text()
  const headers = new Headers(shell.headers)
  headers.set('cache-control', 'no-store')
  headers.delete('content-length')
  headers.delete('etag')
  const body = meta ? withMeta(html, meta, url) : html
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers })
}
