import { type Entity, head, type Source, type Special } from './classes'
import {
  bodyMd,
  features,
  found,
  isLabelStart,
  isUpper,
  type Line,
  level,
  mergeHeads,
  paragraphs,
  paraMd,
  slugify,
  titlecase,
} from './srdlib'

const src = (l: Line): Source => ({ book: 'SRD 2.0', page: l.page })

/** Entities under H12 headings from `first` to `last` page; returns [entities, intro lines, intro sections]. */
export function parse(
  pages: readonly Line[][],
  first: number,
  last: number,
  chapter: string,
  skip: readonly string[] = [],
): [Entity[], Line[], Special[]] {
  let lines = mergeHeads(pages.slice(first - 1, last).flat())
  // start at the chapter heading
  const s = found(
    lines.findIndex((l) => l.kind.startsWith('H') && head(l) === chapter),
    `the ${chapter} heading`,
  )
  lines = lines.slice(s + 1)
  const ents: Entity[] = []
  const intro: Special[] = []
  let cur: Entity | undefined
  let key: string | undefined
  let buf: Line[] = []
  const pre: Line[] = [] // lines before the first entity (chapter intro)
  const flush = (): void => {
    if (cur !== undefined) {
      if (key === 'description') cur.description = bodyMd(buf)
      else if (key === 'features') cur.features = features(buf, false)
      else if (key === 'questions')
        cur.questions = paragraphs(buf)
          .map(paraMd)
          .filter((p) => p.startsWith('- '))
          .map((p) => p.slice(2))
    }
    buf = []
  }
  for (const l of lines) {
    const t = head(l)
    if (l.kind.startsWith('H1') && level(l.kind) >= 17) break // next chapter
    if (l.kind.startsWith('H') && l.kind !== 'H7') {
      flush()
      if (skip.includes(t)) {
        cur = undefined
        key = undefined
        intro.push({ title: titlecase(t), source: src(l), lines: [] })
        continue
      }
      cur = { slug: slugify(t), name: titlecase(t), source: src(l) }
      ents.push(cur)
      key = 'description'
      continue
    }
    if (l.kind.startsWith('B') && !isLabelStart(l) && isUpper(t)) {
      flush()
      key = t.includes('QUESTIONS') ? 'questions' : 'features'
      continue
    }
    if (cur === undefined)
      (intro.length ? ((intro.at(-1) as Special).lines as Line[]) : pre).push(l)
    else buf.push(l)
  }
  flush()
  return [ents, pre, intro]
}
