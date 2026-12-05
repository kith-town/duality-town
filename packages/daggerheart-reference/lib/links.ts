import { all } from './index'

/** Every slug one entity uses to point at another, checked against its target collection. */
export function brokenLinks(): string[] {
  const has = (c: Parameters<typeof all>[0], slug: string) => all(c).some((e) => e.slug === slug)
  const broken: string[] = []
  const check = (from: string, c: Parameters<typeof all>[0], slug: string) => {
    if (!has(c, slug)) broken.push(`${from} -> ${c}/${slug}`)
  }
  for (const k of all('classes')) {
    for (const d of k.domains) check(`classes/${k.slug}`, 'domains', d)
    for (const s of k.subclasses) check(`classes/${k.slug}`, 'subclasses', s)
  }
  for (const s of all('subclasses')) check(`subclasses/${s.slug}`, 'classes', s.class)
  for (const c of all('domain-cards')) check(`domain-cards/${c.slug}`, 'domains', c.domain)
  for (const a of all('ancestries'))
    if (a.variantOf) check(`ancestries/${a.slug}`, 'ancestries', a.variantOf)
  return broken
}
