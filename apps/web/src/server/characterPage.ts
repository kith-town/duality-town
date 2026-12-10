/**
 * `/c/<token>/`: the link to a character's sheet that anyone can open (`shares.ts`). A chat app
 * previews it from this page, which the Worker writes per request: the character's name in the
 * title, their level, heritage and class in the text, and their artwork as the image, or, with
 * none uploaded, their class's preview drawn at build (`/og/character/<class>.png`). A browser
 * goes on to the read-only sheet, `/build/#/s/<token>`.
 *
 * A private, stopped or deleted character's link says only that it shows nothing.
 */
import ancestries from 'daggerheart-reference/data/ancestries.json'
import classes from 'daggerheart-reference/data/classes.json'
import communities from 'daggerheart-reference/data/communities.json'
import subclasses from 'daggerheart-reference/data/subclasses.json'
import { ogPath } from '../og/preview'
import type { Sql } from './db'
import { linkPage } from './linkPage'
import { PORTRAITS_PATH } from './portraits'
import { type SharedCharacter, sharedCharacter } from './shares'

export const CHARACTER_LINK = /^\/c\/([A-Za-z0-9_-]{22})\/?$/

const names = (list: { slug: string; name: string }[]) =>
  new Map(list.map((e) => [e.slug, e.name] as const))
const CLASS = names(classes)
const SUBCLASS = names(subclasses)
const ANCESTRY = names(ancestries)
const COMMUNITY = names(communities)

/** The link's preview text. */
export function characterText(c: SharedCharacter | null): { title: string; description: string } {
  if (!c)
    return {
      title: 'Character sheet · Duality.town',
      description: 'This link does not show a character: it is private, or no longer shared.',
    }
  const name = c.name?.trim() || 'An unnamed character'
  const cls = (c.class && CLASS.get(c.class)) || null
  const sub = (c.subclass && SUBCLASS.get(c.subclass)) || null
  const ancestry = (c.ancestry && ANCESTRY.get(c.ancestry)) || null
  const community = (c.community && COMMUNITY.get(c.community)) || null
  const level = 1 + (Array.isArray(c.levels) ? c.levels.length : 0)
  const who = [`Level ${level}`, ancestry, cls].filter(Boolean).join(' ')
  const what = [sub && `${who} (${sub})`, !sub && who, community && `of the ${community}`]
    .filter(Boolean)
    .join(' ')
  return {
    title: cls ? `${name}, ${cls} · Duality.town` : `${name} · Duality.town`,
    description: `${what}. A read-only Daggerheart™ character sheet on Duality.town.`,
  }
}

/** The preview image: the character's own artwork, else their class's. */
export function characterImage(c: SharedCharacter | null): { image: string; sized: boolean } {
  const key = c?.portrait?.kind === 'upload' ? c.portrait.key : undefined
  if (key) return { image: `${PORTRAITS_PATH}/${encodeURIComponent(key)}/`, sized: false }
  const cls = c?.class && CLASS.has(c.class) ? c.class : undefined
  return { image: ogPath('character', cls), sized: true }
}

/** The answer for a `/c/<token>/` request, or null for any other path. */
export async function characterPage(request: Request, sql: Sql): Promise<Response | null> {
  const m = CHARACTER_LINK.exec(new URL(request.url).pathname)
  if (!m || (request.method !== 'GET' && request.method !== 'HEAD')) return null
  const token = m[1] as string
  const c = await sharedCharacter(sql, token)
  return linkPage(request, {
    ...characterText(c),
    ...characterImage(c),
    app: `/build/#/s/${token}`,
    found: c !== null,
  })
}
