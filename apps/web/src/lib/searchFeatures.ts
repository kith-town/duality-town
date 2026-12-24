import { cap } from './collections'
import { anchor } from './md'
import type { SearchRow } from './search'
import { all, ref } from './srd'

/**
 * Features by their own names: "Rally" opens it on the Bard's page, where its block has the id
 * (components/Features.astro); a weapon's or an armor's, which many share, opens the list of those
 * that have it ("quick feature", `phrasesOf`).
 */
export function featureRows(): SearchRow[] {
  const rows: SearchRow[] = []
  const add = (name: string, kicker: string, page: string) =>
    name && rows.push([name, kicker, `${page}#${anchor(name)}`])
  for (const c of all('classes')) {
    const page = ref('classes', c.slug)
    add(c.hopeFeature.name, `${c.name} Hope feature`, page)
    for (const f of c.classFeatures) add(f.name, `${c.name} class feature`, page)
  }
  for (const s of all('subclasses'))
    for (const part of ['foundation', 'specialization', 'mastery'] as const)
      for (const f of s[part]) add(f.name, `${s.name} ${part} feature`, ref('subclasses', s.slug))
  for (const [collection, what] of [
    ['ancestries', 'ancestry'],
    ['communities', 'community'],
    ['transformations', 'transformation']
  ] as const)
    for (const e of all(collection))
      for (const f of e.features) add(f.name, `${e.name} ${what} feature`, ref(collection, e.slug))
  for (const [collection, what] of [
    ['weapons', 'weapon'],
    ['armor', 'armor']
  ] as const) {
    const names = new Set(all(collection).flatMap(e => (e.feature ? [e.feature.name] : [])))
    for (const name of names)
      rows.push([
        name,
        `${cap(what)} feature`,
        `${ref(collection)}?q=${encodeURIComponent(`${name} feature`)}`
      ])
  }
  return rows
}
