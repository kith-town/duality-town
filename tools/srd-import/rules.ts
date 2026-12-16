import { head, type Source } from './classes'
import {
  Line,
  level,
  mdTable,
  mergeHeads,
  Run,
  richMd,
  S,
  slugify,
  strip,
  tables,
  titlecase,
} from './srdlib'

/** Drop stat blocks (an H12 then a "Tier N" line, up to the next heading) and tables (H8 header + rows). */
function stripRegions(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  let i = 0
  const n = lines.length
  while (i < n) {
    const l = lines[i] as Line
    if (l.kind === 'H12' && i + 1 < n && head(lines[i + 1] as Line).startsWith('Tier ')) {
      i++
      while (
        i < n &&
        !((lines[i] as Line).kind.startsWith('H') && (lines[i] as Line).kind !== 'H7')
      )
        i++
      continue
    }
    if (l.kind === 'H8') {
      const pg = l.page
      const j = i
      while (i < n && (lines[i] as Line).kind === 'H8') i++
      const x0 = l.x0 - 10
      while (
        i < n &&
        (lines[i] as Line).kind === 'P' &&
        (lines[i] as Line).page === pg &&
        (lines[i] as Line).x0 >= x0
      )
        i++
      if (!(pg >= 55 && pg <= 84)) {
        const tb = tables(lines.slice(j, i))
        if (tb.length) {
          const [, names, rows] = tb[0] as (typeof tb)[number]
          const t = new Line(pg, l.x0, l.y0, l.x1, l.y1, [new Run('', false, false, '', 0)])
          t.md = mdTable(names, rows)
          out.push(t)
        }
      }
      continue
    }
    out.push(l)
    i++
  }
  return out
}

const CHAPTERS: [number, string][] = [
  [190, 'Supplemental Campaign Mechanics'],
  [85, 'Running an Adventure'],
  [46, 'Core Mechanics'],
  [7, 'Core Materials'],
  [4, 'Character Creation'],
  [1, 'Introduction'],
]
const RANGES: [number, number][] = [
  [3, 8],
  [9, 9],
  [46, 96],
  [158, 159],
  [183, 189],
  [190, 205],
]
const STOP: Record<number, string> = { 9: 'ASSASSIN' }

export interface Section {
  title: string
  chapter: string
  source: Source
  lines?: Line[]
  h28?: boolean
  body?: string
  slug?: string
}

const EMPTY_HEAD = new RegExp(`(^|\\n\\n)(#+ [^\\n]+)(?=\\n\\n#+ |${S}*$)`, 'g')

export function parse(pages: readonly Line[][]): Section[] {
  let lines: Line[] = []
  for (const [a, b] of RANGES)
    for (let p = a; p <= b; p++)
      for (const l of pages[p - 1] as Line[]) {
        if (p in STOP && l.kind.startsWith('H') && head(l) === STOP[p]) break
        lines.push(l)
      }
  // drop the first-entity regions inside 55-96 that are not rules: stat blocks and tables
  lines = stripRegions(mergeHeads(lines))
  let chapter = ''
  let sections: Section[] = []
  let cur: Section | undefined
  for (const l of lines) {
    const t = head(l)
    if (l.kind === 'H28') {
      chapter = titlecase(t)
      cur = {
        title: chapter,
        chapter,
        source: { book: 'SRD 2.0', page: l.page },
        lines: [],
        h28: true,
      }
      sections.push(cur)
      continue
    }
    if (
      l.kind === 'H17' ||
      (l.kind.startsWith('H') && /^\d+$/.test(l.kind.slice(1)) && level(l.kind) >= 17)
    ) {
      if (/^TIER \d/.test(t)) {
        ;((cur as Section).lines as Line[]).push(l)
        continue
      }
      cur = { title: titlecase(t), chapter, source: { book: 'SRD 2.0', page: l.page }, lines: [] }
      sections.push(cur)
      continue
    }
    if (cur === undefined) continue
    ;(cur.lines as Line[]).push(l)
  }
  // a heading wrapped onto two lines arrives as two sections, the first empty
  const merged: Section[] = []
  for (const s of sections) {
    const last = merged.at(-1)
    if (last && !last.lines?.length && last.source.page === s.source.page && last.h28 === s.h28) {
      last.title = titlecase(`${last.title} ${s.title}`)
      last.lines = s.lines as Line[]
      continue
    }
    merged.push(s)
  }
  sections = merged
  for (const s of sections) {
    const p = s.source.page
    s.chapter = (CHAPTERS.find(([lo]) => p >= lo) as [number, string])[1]
  }
  const out: Section[] = []
  for (const s of sections) {
    delete s.h28
    const lines = s.lines as Line[]
    delete s.lines
    // drop sub-headings left empty by removed tables and stat blocks (twice: one drop can expose another)
    const body = strip(strip(richMd(lines).replace(EMPTY_HEAD, '$1')).replace(EMPTY_HEAD, '$1'))
    if (s.chapter === 'Contents') continue
    if (!body && s.title === s.chapter) continue
    s.body = body
    s.slug = slugify(s.title)
    out.push(s)
  }
  return out
}
