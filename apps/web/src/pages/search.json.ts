import type { APIRoute } from 'astro'
import { SECTIONS } from '../lib/collections'
import { anchor } from '../lib/md'
import type { SearchRow } from '../lib/search'
import { aliasRows } from '../lib/searchAliases'
import { all, bySlug, ref } from '../lib/srd'

/** The ⌘K search index: [name, section title, url, page]. Small enough to load on first open. */
export const GET: APIRoute = () => {
  const rows: SearchRow[] = []
  for (const r of all('rules')) rows.push([r.name, `Rules · ${r.chapter}`, ref('rules', r.slug)])
  for (const r of all('rules'))
    for (const m of r.body.matchAll(/^### (.+)$/gm)) {
      const h = (m[1] ?? '').replace(/[*_]/g, '')
      rows.push([h, `Rules · ${r.name}`, `${ref('rules', r.slug)}#${anchor(h)}`])
    }
  // After the rules' own names, so a section with that very name leads.
  rows.push(
    ...aliasRows(
      slug => bySlug('rules', slug)?.name ?? slug,
      (slug, heading) => `${ref('rules', slug)}${heading ? `#${anchor(heading)}` : ''}`
    )
  )
  for (const { collection, title } of SECTIONS)
    for (const e of all(collection)) rows.push([e.name, title, ref(collection, e.slug)])
  return new Response(JSON.stringify(rows), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  })
}
