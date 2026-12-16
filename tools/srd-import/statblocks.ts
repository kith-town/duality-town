import { type Entity, head } from './classes'
import {
  at,
  features,
  found,
  int,
  joinRuns,
  type Line,
  mergeHeads,
  type Run,
  render,
  S,
  slugify,
  strip,
  titlecase,
} from './srdlib'

const plain = (md: string): string => strip(md.replace(/\*+/g, ''))

/** 'Difficulty: 14 | Thresholds: 8/15 | HP: 8' -> fields. */
function fields(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of text.split('|')) {
    const i = part.indexOf(':')
    if (i >= 0) out[strip(part.slice(0, i)).toLowerCase()] = strip(part.slice(i + 1))
  }
  return out
}

/** Python's `s.split(':', 1)[1]`. */
const afterColon = (s: string): string => s.slice(s.indexOf(':') + 1)
const DAMAGE: Record<string, string> = {
  phy: 'physical',
  mag: 'magic',
  'phy/mag': 'physical or magic',
}
const count = (s: string): number | null => (s === 'None' ? null : int(s))

export function parse(pages: readonly Line[][]): [Entity[], Entity[]] {
  const lines = mergeHeads(pages.slice(96, 182).flat())
  const blocks: { name: string; source: { book: string; page: number }; lines: Line[] }[] = []
  let cur: (typeof blocks)[number] | undefined
  for (const [i, l] of lines.entries()) {
    const t = head(l)
    const nxt = i + 1 < lines.length ? head(lines[i + 1] as Line) : ''
    if (l.kind === 'H12' && nxt.startsWith('Tier ')) {
      cur = { name: titlecase(t), source: { book: 'SRD 2.0', page: l.page }, lines: [] }
      blocks.push(cur)
      continue
    }
    if (l.kind.startsWith('H') && l.kind !== 'H7') {
      cur = undefined
      continue
    }
    if (cur !== undefined) cur.lines.push(l)
  }
  const adversaries: Entity[] = []
  const environments: Entity[] = []
  for (const b of blocks) {
    const ls = b.lines
    const m = new RegExp(`^Tier (\\d+) ([\\p{L}\\p{N}_]+)${S}*(.*)$`, 'u').exec(
      head(ls[0] as Line),
    ) as RegExpExecArray
    const tier = Number(m[1])
    const typ = m[2] as string
    const extra = strip(m[3] as string)
    const e: Entity = { slug: slugify(b.name), name: b.name, source: b.source, tier, type: typ }
    if (typ === 'Horde') e.hordeHp = int((/(\d+)/.exec(extra) as RegExpExecArray)[1] as string)
    let k = 1
    const desc: Line[] = []
    while (
      k < ls.length &&
      (ls[k] as Line).runs.filter((r) => strip(r.text)).every((r) => r.italic) &&
      !((ls[k] as Line).runs[0] as Run).bold
    ) {
      desc.push(ls[k] as Line)
      k++
    }
    e.description = render(joinRuns(desc))
    let featsStart: number | undefined
    const info: Line[] = []
    for (let j = k; j < ls.length; j++) {
      if (head(ls[j] as Line) === 'FEATURES') {
        featsStart = j + 1
        break
      }
      info.push(ls[j] as Line)
    }
    // info lines: "Label: value" lines, wrapping onto the next line
    const entries: Line[][] = []
    for (const l of info) {
      const first = l.runs.find((r) => strip(r.text)) as Run
      if (first.bold && first.text.includes(':')) entries.push([l])
      else if (entries.length) (entries.at(-1) as Line[]).push(l)
    }
    for (const ent of entries) {
      const txt = plain(render(joinRuns(ent)))
      const low = txt.toLowerCase()
      if (low.startsWith('motives & tactics:')) e.motives = strip(afterColon(txt))
      else if (low.startsWith('impulses:')) e.impulses = strip(afterColon(txt))
      else if (low.startsWith('potential adversaries:'))
        e.potentialAdversaries = strip(afterColon(txt))
      else if (low.startsWith('experience:'))
        e.experiences = afterColon(txt)
          .split(',')
          .map((x) => strip(x))
          .filter((x) => x)
      else if (low.startsWith('difficulty:')) {
        const f = fields(txt)
        const dm = /^\d+/.exec(f.difficulty as string)
        e.difficulty = dm ? int(dm[0]) : f.difficulty
        if ('thresholds' in f) {
          let nums: string[] = [...((f.thresholds as string).match(/(\d+|None)/g) ?? [])]
          if (nums.length === 1) nums = [...nums, ...nums]
          e.thresholds = {
            major: count(at(nums, 0, 'thresholds')),
            severe: count(at(nums, 1, 'thresholds')),
          }
        }
        if ('hp' in f) e.hp = count(f.hp as string)
        if ('stress' in f) e.stress = count(f.stress as string)
      } else if (low.startsWith('atk:')) {
        const parts = txt.split('|').map((p) => strip(p))
        const atk: Entity = { modifier: strip(afterColon(parts[0] as string)) }
        const wr = at(parts, 1, `the attack of ${b.name}`)
        const colon = found(wr.indexOf(':'), `a colon in the attack of ${b.name}`)
        atk.name = strip(wr.slice(0, colon))
        atk.range = strip(wr.slice(colon + 1))
        const dm = new RegExp(`^(.*?)${S}+(direct${S}+)?(phy/mag|phy|mag)$`).exec(
          strip(at(parts, 2, `the attack of ${b.name}`)),
        ) as RegExpExecArray
        atk.damage = strip(dm[1] as string)
        atk.damageType = DAMAGE[dm[3] as string]
        if (dm[2]) atk.direct = true
        e.attack = atk
      } else console.error('unknown info', b.name, txt)
    }
    const fl = (featsStart !== undefined ? ls.slice(featsStart) : []).filter((l) => strip(l.text))
    e.features = features(fl)
    ;('impulses' in e ? environments : adversaries).push(e)
  }
  return [adversaries, environments]
}
