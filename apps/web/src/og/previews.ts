/**
 * Link preview images: one 1200×630 PNG per reference page and rules section, plus the site's own,
 * at `/og/<collection>/<slug>.png` (`ogPath`). `kithtown/astro` draws them (`./render.ts`) in Node
 * after the build into the static assets, so the Worker never runs Satori; the dev server draws
 * them on request (`astro.config.ts`).
 */
import { diffEditions } from 'daggerheart-reference/diff'
import { editionPairs } from 'daggerheart-reference/editions'
import { pairSlug } from '../lib/changelog'
import { SECTIONS } from '../lib/collections'
import { all, withPlaytest } from '../lib/srd'
import {
  CAMPAIGN_PREVIEW,
  changelogPreview,
  characterPreview,
  INVITE_PREVIEW,
  listPreview,
  ogPath,
  PAGE_PREVIEWS,
  type PageName,
  type Preview,
  previewOf,
  SITE_PREVIEW
} from './preview'

/** Every preview image: its served path and what it shows. */
export function* previews(): Generator<[string, Preview]> {
  yield [ogPath('site'), SITE_PREVIEW]
  yield [ogPath('invite'), INVITE_PREVIEW]
  yield [ogPath('campaign'), CAMPAIGN_PREVIEW]
  yield [ogPath('character'), characterPreview()]
  for (const cls of withPlaytest('classes'))
    yield [ogPath('character', cls.slug), characterPreview(cls)]
  for (const name of Object.keys(PAGE_PREVIEWS) as PageName[])
    yield [ogPath('page', name), PAGE_PREVIEWS[name]]
  for (const section of SECTIONS)
    yield [ogPath('list', section.collection), listPreview(section, all(section.collection).length)]
  for (const { before, after } of editionPairs()) {
    const [from, to] = [before.edition.version, after.edition.version]
    const changed = diffEditions(before, after).reduce(
      (n, d) => n + d.added.length + d.removed.length + d.changed.length,
      0
    )
    yield [ogPath('changelog', pairSlug(from, to)), changelogPreview(from, to, changed)]
  }
  for (const r of all('rules')) yield [ogPath('rules', r.slug), previewOf('rules', r)]
  for (const { collection } of SECTIONS)
    for (const e of withPlaytest(collection))
      yield [ogPath(collection, e.slug), previewOf(collection, e)]
}
