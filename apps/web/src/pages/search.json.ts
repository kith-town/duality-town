import type { APIRoute } from 'astro'
import { SECTIONS } from '../lib/collections'
import { anchor } from '../lib/md'
import { all, ref } from '../lib/srd'

/** The ⌘K search index: [name, section title, url, page]. Small enough to load on first open. */
export const GET: APIRoute = () => {
  const rows: [string, string, string][] = []
  for (const r of all('rules')) rows.push([r.name, `Rules · ${r.chapter}`, ref('rules', r.slug)])
  for (const r of all('rules'))
    for (const m of r.body.matchAll(/^### (.+)$/gm)) {
      const h = (m[1] ?? '').replace(/[*_]/g, '')
      rows.push([h, `Rules · ${r.name}`, `${ref('rules', r.slug)}#${anchor(h)}`])
    }
  for (const { collection, title } of SECTIONS)
    for (const e of all(collection)) rows.push([e.name, title, ref(collection, e.slug)])
  return new Response(JSON.stringify(rows), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
