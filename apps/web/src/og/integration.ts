/**
 * Link preview images: one 1200×630 PNG per reference page and rules section, plus the site's own,
 * at `/og/<collection>/<slug>.png` (`ogPath`). Drawn in Node after the build into the static
 * assets, so the Worker never runs Satori; the dev server draws them on request.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import type { AstroIntegration } from 'astro'
import { SECTIONS } from '../lib/collections'
import { all, bySlug } from '../lib/srd'
import {
  INVITE_PREVIEW,
  ogPath,
  type Preview,
  type PreviewKind,
  previewOf,
  SITE_PREVIEW,
} from './preview'
import { renderPreview } from './render'

/** Every preview image: its served path and what it shows. */
export function* previews(): Generator<[string, Preview]> {
  yield [ogPath('site'), SITE_PREVIEW]
  yield [ogPath('invite'), INVITE_PREVIEW]
  for (const r of all('rules')) yield [ogPath('rules', r.slug), previewOf('rules', r)]
  for (const { collection } of SECTIONS)
    for (const e of all(collection)) yield [ogPath(collection, e.slug), previewOf(collection, e)]
}

/** The preview a path names, or undefined. */
function previewAt(path: string): Preview | undefined {
  if (path === ogPath('site')) return SITE_PREVIEW
  if (path === ogPath('invite')) return INVITE_PREVIEW
  const m = /^\/og\/([a-z-]+)\/([a-z0-9-]+)\.png$/.exec(path)
  if (!m) return undefined
  const [, kind, slug] = m as unknown as [string, PreviewKind, string]
  if (kind !== 'rules' && !SECTIONS.some((s) => s.collection === kind)) return undefined
  const entity = bySlug(kind, slug)
  return entity && previewOf(kind, entity)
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
