import type { Entity } from './classes'
import { bodyMd, isUpper, type Line, S, slugify, strip, titlecase } from './srdlib'

type Card = Entity & { _lines: Line[] }

export function parse(pages: readonly Line[][]): Entity[] {
  const lines = pages.slice(205).flat()
  const cards: Card[] = []
  let cur: Card | undefined
  let domain: string | undefined
  for (const l of lines) {
    const t = strip(l.text.replace(new RegExp(`${S}+`, 'g'), ' '))
    let m = /^([A-Z]+) DOMAIN$/.exec(t)
    if (l.kind.startsWith('H') && m) {
      domain = (m[1] as string).toLowerCase()
      cur = undefined
      continue
    }
    if (l.kind.startsWith('H')) continue
    if (
      l.kind === 'B11' &&
      isUpper(t) &&
      domain &&
      cur &&
      !cur._lines.length &&
      !('level' in cur)
    ) {
      cur.name = titlecase(`${cur.name} ${t}`)
      cur.slug = slugify(cur.name as string)
      continue
    }
    if (l.kind === 'B11' && isUpper(t) && domain && !t.startsWith('LEVEL')) {
      cur = {
        slug: slugify(t),
        name: titlecase(t),
        source: { book: 'SRD 2.0', page: l.page },
        domain,
        _lines: [],
      }
      cards.push(cur)
      continue
    }
    m = /^Level (\d+) ([\p{L}\p{N}_]+) (Ability|Spell|Grimoire)$/u.exec(t)
    if (cur && m && 'level' in cur) {
      // the name line was not detected as a heading: take it back from the last card's text
      const nm: Line[] = []
      while (
        cur._lines.length &&
        isUpper((cur._lines.at(-1) as Line).text.replace(/[^A-Za-z]/g, ''))
      )
        nm.unshift(cur._lines.pop() as Line)
      const name = nm.map((x) => strip(x.text.replace(/[^A-Z’' -]/g, ''), ' -')).join(' ')
      if (!name) throw new Error(t)
      cur = {
        slug: slugify(name),
        name: titlecase(name),
        source: { book: 'SRD 2.0', page: l.page },
        domain,
        _lines: [],
      }
      cards.push(cur)
    }
    if (cur && m) {
      cur.level = Number.parseInt(m[1] as string, 10)
      cur.type = (m[3] as string).toLowerCase()
      if ((m[2] as string).toLowerCase() !== domain) throw new Error(`${t} ${domain}`)
      continue
    }
    const recall = /^Recall Cost: (\d+)$/.exec(t)
    if (cur && recall) {
      cur.recallCost = Number.parseInt(recall[1] as string, 10)
      continue
    }
    if (cur) cur._lines.push(l)
  }
  return cards.map((c) => {
    const { _lines, ...card } = c
    return { ...card, text: bodyMd(_lines) }
  })
}
