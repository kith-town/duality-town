/**
 * Shared helpers: group the SRD's styled lines into paragraphs, entities and Markdown.
 *
 * The kit reads the PDF (`kithtown/rules/pdf`, on MuPDF, the engine PyMuPDF wraps), so its
 * lines, runs and boxes are the ones the layout rules below were written against.
 */
import { readFileSync } from 'node:fs'
import { joinLines, readPdf, runsMarkdown } from 'kithtown/rules/pdf'

// Python's whitespace (`str.isspace`, `re` `\s`): JavaScript's `\s` adds U+FEFF and lacks
// U+001C-U+001F and U+0085.
const WS =
  '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000'
export const S = `[${WS}]`
const LEAD = new RegExp(`^${S}+`)
const TRAIL = new RegExp(`${S}+$`)

/** Python's `str.strip()`, `lstrip()`, `rstrip()`, optionally of the given characters. */
export function strip(s: string, chars?: string): string {
  return rstrip(lstrip(s, chars), chars)
}
export function lstrip(s: string, chars?: string): string {
  if (chars === undefined) return s.replace(LEAD, '')
  let i = 0
  while (i < s.length && chars.includes(s[i] as string)) i++
  return s.slice(i)
}
export function rstrip(s: string, chars?: string): string {
  if (chars === undefined) return s.replace(TRAIL, '')
  let i = s.length
  while (i > 0 && chars.includes(s[i - 1] as string)) i--
  return s.slice(0, i)
}
/** Python's `str.split()` with no separator. */
export function words(s: string): string[] {
  return strip(s)
    .split(new RegExp(`${S}+`))
    .filter(w => w !== '')
}
const cased = (s: string): boolean => s.toLowerCase() !== s.toUpperCase()
/** Python's `str.isupper()`: some cased character, none of them lower case. */
export function isUpper(s: string): boolean {
  return [...s].some(cased) && [...s].every(c => !cased(c) || c === c.toUpperCase())
}
/** Python's `str.islower()`. */
export function isLower(s: string): boolean {
  return [...s].some(cased) && [...s].every(c => !cased(c) || c === c.toLowerCase())
}
// The font's private-use digits.
const PUA: Record<number, string> = { 58687: '0' }
for (let n = 1; n <= 9; n++) PUA[0xe540 + n] = String(n)

export class Run {
  constructor(
    public text: string,
    public bold: boolean,
    public italic: boolean,
    public font: string,
    public size: number
  ) {}
}

export class Line {
  md: string | undefined
  constructor(
    public page: number,
    public x0: number,
    public y0: number,
    public x1: number,
    public y1: number,
    public runs: Run[]
  ) {}

  get text(): string {
    return this.runs.map(r => r.text).join('')
  }

  get kind(): string {
    if (this.md !== undefined) return 'TABLE'
    const r = this.runs.find(r => strip(r.text)) ?? (this.runs[0] as Run)
    if (r.font.includes('Eveleth')) return `H${Math.trunc(r.size)}`
    if (r.bold && r.size >= 10 && !r.italic) return `B${Math.trunc(r.size)}`
    return 'P'
  }
}

/** A heading kind's size: "H12" is 12. */
export const level = (kind: string): number => Number(kind.slice(1))

const FOOTER = new RegExp(`^${S}*\\d+${S}*$`)

/** The SRD's pages of styled lines, its running footer left out. */
export function load(pdfPath: string): Line[][] {
  return readPdf(readFileSync(pdfPath), {
    chars: PUA,
    bold: f => f.includes('Bold') || f.includes('Black'),
    italic: f => f.includes('Italic'),
    skip: l => {
      const text = l.runs.map(r => r.text).join('')
      return l.y0 > 745 && (FOOTER.test(text) || text.includes('Daggerheart SRD'))
    }
  }).map(page =>
    page.map(
      l =>
        new Line(
          l.page,
          l.x0,
          l.y0,
          l.x1,
          l.y1,
          l.runs.map(r => new Run(r.text, r.bold, r.italic, r.font, r.size))
        )
    )
  )
}

/** Runs to Markdown with **bold** and *italic*. */
export const render = (runs: readonly Run[]): string => runsMarkdown(runs)

/** Lines of one paragraph to one run list; a hyphen at a line end joins without a space. */
export function joinRuns(lines: readonly Line[]): Run[] {
  return joinLines(lines).map(r => new Run(r.text, r.bold, r.italic, r.font, r.size))
}

export const BULLET: RegExp = new RegExp(`^${S}*[•◦▪●→]${S}*`)

/** A paragraph that opens with a bold-italic label ("Name:" or "Name - Kind:"). */
export function isLabelStart(line: Line): boolean {
  const r = line.runs.find(r => strip(r.text))
  return !!(r?.bold && r.italic)
}

const allItal = (l: Line): boolean => l.runs.filter(r => strip(r.text)).every(r => r.italic)
const endsWith = (s: string, ends: readonly string[]): boolean => ends.some(e => s.endsWith(e))

/**
 * Group body lines into paragraphs: a new one at a bullet, a label, a heading or a vertical gap.
 * A page or column break continues the paragraph unless the last line ended a sentence.
 */
export function paragraphs(lines: readonly Line[], gap = 3.5): Line[][] {
  const paras: Line[][] = []
  let cur: Line[] = []
  for (const l of lines) {
    if (cur.length) {
      const p = cur.at(-1) as Line
      const head = cur[0] as Line
      let isNew: boolean
      if (BULLET.test(l.text) || l.kind !== 'P' || p.kind !== 'P') isNew = true
      else if (isLabelStart(l)) {
        // a bullet whose bold-italic label wraps: the next line sits at the bullet's text indent
        isNew = !(
          BULLET.test(head.text) &&
          l.page === p.page &&
          -3 <= l.y0 - p.y1 &&
          l.y0 - p.y1 <= gap &&
          l.x0 > head.x0 + 1 &&
          !endsWith(rstrip(p.text), ['.', ':'])
        )
      } else if (
        BULLET.test(head.text) &&
        l.page === p.page &&
        l.y0 > p.y0 &&
        head.x0 - 10 < l.x0 &&
        l.x0 < head.x0 - 1
      )
        isNew = true // back out to the margin after a bullet: a new paragraph, not a wrapped bullet
      else if (allItal(l) && !allItal(p) && endsWith(rstrip(p.text), ['.', '?', '!', ')']))
        isNew = true
      else if (l.page !== p.page || l.y0 < p.y0 - 5 || Math.abs(l.x0 - p.x0) > 60)
        isNew = endsWith(rstrip(p.text), ['.', ':', '?', '!', '”', '"'])
      else isNew = l.y0 - p.y1 > gap
      if (isNew) {
        paras.push(cur)
        cur = []
      }
    }
    cur.push(l)
  }
  if (cur.length) paras.push(cur)
  return paras
}

export function paraMd(lines: readonly Line[]): string {
  const runs = joinRuns(lines)
  let bullet = false
  for (const r of runs) {
    if (strip(r.text)) {
      if (BULLET.test(r.text)) {
        r.text = r.text.replace(BULLET, '')
        bullet = true
      }
      break
    }
  }
  const md = render(runs)
  return bullet ? `- ${md}` : md
}

/** Paragraphs to Markdown: bullets one per line, paragraphs separated by a blank line. */
export function bodyMd(lines: readonly Line[]): string {
  const out: string[] = []
  for (const p of paragraphs(lines)) {
    const md = paraMd(p)
    if (out.length && md.startsWith('- ') && (out.at(-1) as string).startsWith('- '))
      out[out.length - 1] += `\n${md}`
    else out.push(md)
  }
  return out.join('\n\n')
}

const SMALL = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'from',
  'in',
  'into',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
  'over'
])
const ACRONYM: Record<string, string> = {
  Gm: 'GM',
  Pc: 'PC',
  Pcs: 'PCs',
  Hp: 'HP',
  Npc: 'NPC',
  Npcs: 'NPCs'
}

export function titlecase(s: string): string {
  const w = strip(s)
    .replace(new RegExp(`${S}+`, 'g'), ' ')
    .toLowerCase()
    .split(' ')
  const out = w.map((word, i) =>
    i && i < w.length - 1 && SMALL.has(word)
      ? word
      : word
          .split('-')
          .map(p => p.slice(0, 1).toUpperCase() + p.slice(1))
          .join('-')
  )
  return out
    .join(' ')
    .replace(/(’|')S(?![\p{L}\p{N}_])/gu, '$1s')
    .replace(
      /(?<![\p{L}\p{N}_])(Gm|Pc|Pcs|Hp|Npc|Npcs)(?![\p{L}\p{N}_])/gu,
      m => ACRONYM[m] as string
    )
}

export function slugify(s: string): string {
  // Python's encode('ascii', 'ignore'): drop every character past ASCII.
  const ascii = [...s.normalize('NFKD')].filter(c => (c.codePointAt(0) as number) < 0x80).join('')
  return ascii
    .toLowerCase()
    .replaceAll("'", '')
    .replaceAll('’', '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Split lines at heading lines: [heading line or undefined, body lines][]. */
export function segments(
  lines: readonly Line[],
  isHead: (l: Line) => boolean
): [Line | undefined, Line[]][] {
  const segs: [Line | undefined, Line[]][] = [[undefined, []]]
  for (const l of lines) {
    if (isHead(l)) segs.push([l, []])
    else (segs.at(-1) as [Line | undefined, Line[]])[1].push(l)
  }
  return (segs[0] as [Line | undefined, Line[]])[1].length ? segs : segs.slice(1)
}

/** Leading bold-italic runs as a label ("Name - Kind:"), the rest as text runs. */
export function splitLabel(runs: readonly Run[]): [string, Run[]] {
  let label = ''
  let i = 0
  while (
    i < runs.length &&
    (((runs[i] as Run).bold && (runs[i] as Run).italic) || (label && !strip((runs[i] as Run).text)))
  ) {
    label += (runs[i] as Run).text
    i++
  }
  const rest = runs.slice(i).map(r => new Run(r.text, r.bold, r.italic, r.font, r.size))
  const first = rest[0]
  if (
    label &&
    !endsWith(strip(label), [':', '.']) &&
    first &&
    [':', '.'].includes(lstrip(first.text).slice(0, 1))
  ) {
    label = strip(label) + lstrip(first.text).slice(0, 1)
    first.text = lstrip(first.text).slice(1)
  }
  // "***Toxic Concoctions:* Mark a Stress**": a bold label may run past the colon
  const lab = strip(label)
  const m = lab.includes(':')
    ? new RegExp(`^([^]*:)${S}*([^]*)$`).exec(lab)
    : new RegExp(`^([^]*?\\.)${S}*([^]*)$`).exec(lab)
  if (m?.[2]) {
    label = m[1] as string
    rest.unshift(new Run(`${m[2]} `, true, true, '', 0))
  }
  return [strip(label), rest]
}

export interface Feature {
  name: string
  kind?: string
  text: string
}

/** Body lines to [{name, kind?, text}]: a feature starts at each bold-italic label. */
export function features(lines: readonly Line[], kinds = true): Feature[] {
  const out: Feature[] = []
  for (const p of paragraphs(lines)) {
    const runs = joinRuns(p)
    const bullet = BULLET.test(
      runs
        .slice(0, 2)
        .map(r => r.text)
        .join('')
    )
    const [label, rest] = bullet ? (['', runs] as [string, Run[]]) : splitLabel(runs)
    if (label && endsWith(label, [':', '.'])) {
      const name = strip(label.slice(0, -1))
      const f: Feature = { name, text: '' }
      if (kinds) {
        const m = new RegExp(
          `^([^]*?)${S}+[-–—]${S}+(Passive|Action|Reaction|Fear|Evolution)$`
        ).exec(name)
        if (m) {
          f.name = strip(m[1] as string)
          f.kind = (m[2] as string).toLowerCase()
        }
      }
      // key order as the Python wrote it: name, kind, text
      const { text: _t, ...head } = f
      out.push({ ...head, text: render(rest) })
    } else if (out.length) {
      const md = paraMd(p)
      const last = out.at(-1) as Feature
      const sep =
        md.startsWith('- ') && (last.text.split('\n').at(-1) as string).startsWith('- ')
          ? '\n'
          : '\n\n'
      last.text = strip(last.text + sep + md)
    } else out.push({ name: '', text: paraMd(p) })
  }
  return out
}

/** Join a heading that wraps onto two lines ("WORKING WITH" / "YOUR COMPANION"). */
export function mergeHeads(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  for (const l of lines) {
    const p = out.at(-1)
    if (
      p?.kind.startsWith('H') &&
      l.kind === p.kind &&
      l.page === p.page &&
      Math.abs(l.x0 - p.x0) < 4 &&
      -12 <= l.y0 - p.y1 &&
      l.y0 - p.y1 < 6
    ) {
      p.runs = [...p.runs, new Run(' ', false, false, '', 0), ...l.runs]
      p.y1 = l.y1
      continue
    }
    out.push(l)
  }
  return out
}

/** Prose with sub-headings (H/B/S lines that are not labels) to Markdown. */
export function richMd(lines: readonly Line[], lvl = 3): string {
  const out: string[] = []
  const buf: Line[] = []
  let lastHead: Line | undefined
  const flush = (): void => {
    if (buf.length) {
      const b = bodyMd(buf)
      if (b) out.push(b)
      buf.length = 0
    }
  }
  const hashes = '#'.repeat(lvl)
  for (const l of lines) {
    const t = strip(l.text)
    if (l.kind === 'TABLE') {
      lastHead = undefined
      flush()
      out.push(l.md as string)
      continue
    }
    const first = l.runs[0] as Run
    if (
      (l.kind.startsWith('H') ||
        l.kind.startsWith('B') ||
        (first.size >= 10 && !first.italic && isUpper(t))) &&
      !isLabelStart(l) &&
      !t.slice(0, -1).includes(':')
    ) {
      flush()
      const text = titlecase(t.replaceAll('*', ''))
      const p = lastHead
      if (
        p !== undefined &&
        out.length &&
        (out.at(-1) as string).startsWith('#') &&
        p.kind === l.kind &&
        p.page === l.page &&
        -12 <= l.y0 - p.y1 &&
        l.y0 - p.y1 < 6 &&
        Math.abs(l.x0 - p.x0) < 4
      ) {
        out[out.length - 1] =
          `${hashes} ${titlecase(`${strip(p.text).replaceAll('*', '')} ${t.replaceAll('*', '')}`)}`
        p.runs = [...p.runs, ...l.runs]
        p.y1 = l.y1
      } else {
        out.push(`${hashes} ${text}`)
        lastHead = l
      }
    } else buf.push(l)
  }
  flush()
  return out.join('\n\n')
}

export type Row = Map<number, Line[]>
export type Context = Record<string, unknown>

/**
 * How far right a table's columns moved when it runs on over a page break with no new header (left
 * and right pages have different margins), or undefined when the new page's first lines are not
 * another row: every column must line up with the first row's.
 */
function carriedOver(
  lines: readonly Line[],
  i: number,
  first: Row | undefined
): number | undefined {
  const next = lines[i] as Line
  const cols = [...(first?.values() ?? [])].map(c => c[0])
  const x0 = cols[0]?.x0
  if (x0 === undefined || cols.length < 2 || next.kind !== 'P') return undefined
  const shift = next.x0 - x0
  const beside = lines
    .slice(i, i + cols.length)
    .filter(l => l.kind === 'P' && l.page === next.page && Math.abs(l.y0 - next.y0) < 3)
  return cols.every(c => c && beside.some(l => Math.abs(l.x0 - c.x0 - shift) < 3))
    ? shift
    : undefined
}

/** Find tables (a row of H8 header cells) and return [context, header names, rows of {col: lines}]. */
export function tables(
  lines: readonly Line[],
  onContext?: (ctx: Context, l: Line) => void
): [Context, string[], Row[]][] {
  let i = 0
  const n = lines.length
  const ctx: Context = {}
  const out: [Context, string[], Row[]][] = []
  while (i < n) {
    const l = lines[i] as Line
    if (l.kind === 'H8') {
      // header row: consecutive H8 lines on one page (two-line headers like "Base / Thresholds")
      const hdr: Line[] = []
      while (i < n && (lines[i] as Line).kind === 'H8' && (lines[i] as Line).page === l.page) {
        hdr.push(lines[i] as Line)
        i++
      }
      const cols = new Map<number, string>()
      for (const h of hdr) {
        const near = [...cols.keys()]
        const key =
          near.length && Math.min(...near.map(x => Math.abs(x - h.x0))) < 25
            ? near.reduce((a, b) => (Math.abs(b - h.x0) < Math.abs(a - h.x0) ? b : a))
            : undefined
        if (key === undefined) cols.set(h.x0, strip(h.text))
        else
          cols.set(
            key,
            h.y0 > (hdr[0] as Line).y0
              ? strip(`${cols.get(key)} ${strip(h.text)}`)
              : `${strip(h.text)} ${cols.get(key)}`
          )
      }
      const xs = [...cols.keys()].sort((a, b) => a - b)
      const names = xs.map(x =>
        strip((cols.get(x) as string).replace(new RegExp(`${S}+`, 'g'), ' '))
      )
      let bounds = xs.map(x => x - 6)
      const col = (line: Line): number => {
        let c = 0
        for (const [k, b] of bounds.entries()) if (line.x0 >= b) c = k
        return c
      }
      const rows: Row[] = []
      let cur: Row | undefined
      let last0: Line | undefined
      let page = l.page
      while (i < n) {
        const m = lines[i] as Line
        if (m.page !== page) {
          const shift = m.page === page + 1 ? carriedOver(lines, i, rows[0]) : undefined
          if (shift === undefined) break
          page = m.page
          bounds = xs.map(x => x - 6 + shift)
          last0 = undefined
        }
        if (m.kind !== 'P' || m.x0 < (bounds[0] as number) - 4) break
        const c = col(m)
        if (c === 0 && (last0 === undefined || m.y0 - last0.y1 > 2.5)) {
          cur = new Map(xs.map((_x, k) => [k, []]))
          rows.push(cur)
        }
        if (c === 0) last0 = m
        if (cur !== undefined) (cur.get(c) as Line[]).push(m)
        i++
      }
      out.push([{ ...ctx }, names, rows])
      continue
    }
    onContext?.(ctx, l)
    i++
  }
  return out
}

export function cell(lines: readonly Line[]): string {
  return lines.length ? render(joinRuns(lines)) : ''
}

export function mdTable(names: readonly string[], rows: readonly Row[]): string {
  const esc = (x: string): string => strip(x.replaceAll('|', '\\|'))
  const out = [
    `| ${names.map(n => (isUpper(n) || isLower(n) ? titlecase(n) : n)).join(' | ')} |`,
    `|${' --- |'.repeat(names.length)}`
  ]
  for (const r of rows)
    out.push(`| ${names.map((_n, k) => esc(cell(r.get(k) as Line[]))).join(' | ')} |`)
  return out.join('\n')
}

/** An index `findIndex` gave, refusing -1 as Python's `next(...)` refused an empty search. */
export function found(index: number, what: string): number {
  if (index < 0) throw new Error(`not found in the SRD: ${what}`)
  return index
}

/** Python's `int(s)`: a whole number, optionally signed and space-padded, or an error. */
export function int(s: string): number {
  const t = strip(s)
  if (!/^[+-]?\d+$/.test(t)) throw new Error(`not a whole number: ${JSON.stringify(s)}`)
  return Number(t)
}

/** Python's `a, b = parts`: exactly two, or an error. */
export function two<T>(parts: readonly T[], what: string): [T, T] {
  if (parts.length !== 2) throw new Error(`expected two parts in ${what}, found ${parts.length}`)
  return [parts[0] as T, parts[1] as T]
}

/** Python's `xs[i]`: the item, or an error. */
export function at<T>(xs: readonly T[], i: number, what: string): T {
  const x = xs.at(i)
  if (x === undefined) throw new Error(`nothing at ${i} in ${what}`)
  return x
}
