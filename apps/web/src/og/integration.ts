/**
 * Link preview images: one 1200×630 PNG per reference page and rules section, plus the site's own,
 * at `/og/<collection>/<slug>.png` (`ogPath`). Drawn in Node after the build into the static
 * assets, so the Worker never runs Satori; the dev server draws them on request.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import type { AstroIntegration } from 'astro'
import { diffEditions } from 'daggerheart-reference/diff'
import { editionPairs } from 'daggerheart-reference/editions'
import { pairSlug } from '../lib/changelog'
import { SECTIONS } from '../lib/collections'
import { all } from '../lib/srd'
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
  SITE_PREVIEW,
} from './preview'
import { renderPreview } from './render'

/** Every preview image: its served path and what it shows. */
export function* previews(): Generator<[string, Preview]> {
  yield [ogPath('site'), SITE_PREVIEW]
  yield [ogPath('invite'), INVITE_PREVIEW]
  yield [ogPath('campaign'), CAMPAIGN_PREVIEW]
  yield [ogPath('character'), characterPreview()]
  for (const cls of all('classes')) yield [ogPath('character', cls.slug), characterPreview(cls)]
  for (const name of Object.keys(PAGE_PREVIEWS) as PageName[])
    yield [ogPath('page', name), PAGE_PREVIEWS[name]]
  for (const section of SECTIONS)
    yield [ogPath('list', section.collection), listPreview(section, all(section.collection).length)]
  for (const { before, after } of editionPairs()) {
    const [from, to] = [before.edition.version, after.edition.version]
    const changed = diffEditions(before, after).reduce(
      (n, d) => n + d.added.length + d.removed.length + d.changed.length,
      0,
    )
    yield [ogPath('changelog', pairSlug(from, to)), changelogPreview(from, to, changed)]
  }
  for (const r of all('rules')) yield [ogPath('rules', r.slug), previewOf('rules', r)]
  for (const { collection } of SECTIONS)
    for (const e of all(collection)) yield [ogPath(collection, e.slug), previewOf(collection, e)]
}

/** The preview a path names, or undefined: for the dev server, which draws them on request. */
let byPath: Map<string, Preview> | undefined
function previewAt(path: string): Preview | undefined {
  byPath ??= new Map(previews())
  return byPath.get(path)
}

export default function ogImages(): AstroIntegration {
  return {
    name: 'og-images',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const preview = req.url?.startsWith('/og/')
            ? previewAt(req.url.split('?')[0] ?? '')
            : undefined
          if (!preview) return next()
          res.setHeader('Content-Type', 'image/png')
          res.end(await renderPreview(preview))
        })
      },
      'astro:build:done': async ({ dir, logger }) => {
        const started = performance.now()
        const all = [...previews()]
        const folders = new Set(all.map(([path]) => new URL('.', new URL(`.${path}`, dir)).href))
        for (const folder of folders) await mkdir(new URL(folder), { recursive: true })
        // A few at a time: Satori lays out on this thread while resvg rasterises on the pool.
        let next = 0
        const work = async () => {
          for (let i = next++; i < all.length; i = next++) {
            const [path, preview] = all[i] as [string, Preview]
            await writeFile(new URL(`.${path}`, dir), await renderPreview(preview))
          }
        }
        await Promise.all(Array.from({ length: 8 }, work))
        logger.info(
          `${all.length} preview images in ${Math.round((performance.now() - started) / 1000)}s`,
        )
      },
    },
  }
}
