/**
 * Normalize the Daggerheart SRD 2.0 PDF into one JSON file per collection.
 *
 *     bun tools/srd-import/normalize.ts ../dh-rules/srd/DH_SRD_2_2026_08_25.pdf <out dir>
 *
 * Run `bun run format` afterwards: Biome owns the JSON layout.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as cards from './cards'
import type { Entity, Source, Special } from './classes'
import * as classes from './classes'
import * as equipment from './equipment'
import * as heritage from './heritage'
import type { Section } from './rules'
import * as rules from './rules'
import { bodyMd, found, type Line, load, richMd, S, slugify, strip, titlecase } from './srdlib'
import * as statblocks from './statblocks'

const DOMAINS = [
  'ARCANA',
  'BLADE',
  'BONE',
  'CODEX',
  'DREAD',
  'GRACE',
  'MIDNIGHT',
  'SAGE',
  'SPLENDOR',
  'VALOR',
]

function domains(pages: readonly Line[][]): Entity[] {
  const out: (Entity & { _l: Line[] })[] = []
  let cur: (Entity & { _l: Line[] }) | undefined
  for (const l of pages[6] as Line[]) {
    const t = strip(l.text)
    if (l.kind === 'H12' && DOMAINS.includes(t)) {
      cur = {
        slug: slugify(t),
        name: titlecase(t),
        source: { book: 'SRD 2.0', page: l.page },
        _l: [],
      }
      out.push(cur)
    } else if (cur) cur._l.push(l)
  }
  return out.map(({ _l, ...d }) => ({ ...d, description: bodyMd(_l) }))
}

export function normalize(pdf: string): Record<string, unknown[]> {
  const pages = load(pdf)
  const data: Record<string, unknown[]> = {}
  const [c, s, sp] = classes.parse(pages)
  let bf: Entity[] = []
  for (const x of sp) {
    if (x.title === 'Beastform Options') {
      const lines = x.lines as Line[]
      const idx = found(
        lines.findIndex((l) => classes.head(l) === 'TIER 1'),
        'TIER 1 in Beastform Options',
      )
      bf = classes.beastforms(x)
      x.lines = lines.slice(0, idx)
    }
  }
  for (const x of sp) {
    const lines = x.lines as Line[]
    delete x.lines
    x.body = richMd(lines)
    delete x.class
  }
  data.classes = c
  data.subclasses = s
  data.beastforms = bf
  const [anc, apre, aintro] = heritage.parse(pages, 32, 38, 'ANCESTRIES', [
    'ANCESTRY FEATURES',
    'MIXED ANCESTRY',
  ])
  for (const a of anc) {
    if ((a.slug as string).endsWith('kin') && a.slug !== 'elemental-kin')
      a.variantOf = 'elemental-kin'
    if (!('features' in a)) a.features = []
  }
  const [com, cpre] = heritage.parse(pages, 38, 42, 'COMMUNITIES')
  for (const x of com) {
    const paras = (x.description as string).split('\n\n')
    const last = paras.at(-1) as string
    if (last.startsWith('*') && last.includes(' are often ')) {
      const said = last.replaceAll('*', '')
      const adj = said.slice(said.indexOf(' are often ') + ' are often '.length).replace(/\.+$/, '')
      x.adjectives = adj
        .split(new RegExp(`,${S}*(?:and${S}+)?|${S}+and${S}+`))
        .map((a) => strip(a))
        .filter((a) => a)
      x.description = paras.slice(0, -1).join('\n\n')
    }
  }
  const [tra, tpre, tintro] = heritage.parse(pages, 42, 45, 'TRANSFORMATIONS', [
    'GRANTING TRANSFORMATIONS',
  ])
  data.ancestries = anc
  data.communities = com
  data.transformations = tra
  data.domains = domains(pages)
  data['domain-cards'] = cards.parse(pages)
  const [w, a, i, cons] = equipment.parse(pages)
  data.weapons = w
  data.armor = a
  data.items = i
  data.consumables = cons
  const [adv, env] = statblocks.parse(pages)
  for (const x of [...adv, ...env]) {
    const d = x.description as string
    if (d.startsWith('*') && d.endsWith('*') && d.split('*').length - 1 === 2)
      x.description = d.slice(1, -1)
  }
  data.adversaries = adv
  data.environments = env
  const rl: Section[] = rules.parse(pages)
  // chapter intros that live beside the entity lists
  const intro = (title: string, page: number, body: string): Section => ({
    title,
    chapter: 'Core Materials',
    source: { book: 'SRD 2.0', page } as Source,
    body,
    slug: slugify(title),
  })
  const sections = (pre: Line[], more: Special[]): string =>
    [richMd(pre), ...more.map((x) => `### ${x.title}\n\n${richMd(x.lines as Line[])}`)].join('\n\n')
  const extra = [
    intro('Ancestries', 32, sections(apre, aintro)),
    intro('Communities', 38, richMd(cpre)),
    intro('Transformations', 42, sections(tpre, tintro)),
  ]
  for (const x of sp) extra.push(intro(x.title, x.source.page, x.body as string))
  // keep book order: insert the intros after "Classes"
  const k =
    found(
      rl.findIndex((x) => x.slug === 'classes'),
      'the Classes rules section',
    ) + 1
  rl.splice(k, 0, ...extra)
  // a chapter's own intro comes first in its chapter
  for (const ch of new Set(rl.map((x) => x.chapter))) {
    const own = rl.filter((x) => x.title === ch)
    if (own.length) {
      const first = rl.findIndex((x) => x.chapter === ch)
      rl.splice(rl.indexOf(own[0] as Section), 1)
      rl.splice(first, 0, own[0] as Section)
    }
  }
  const seen = new Set<string>()
  for (const x of rl) {
    if (seen.has(x.slug as string)) x.slug = slugify(`${x.chapter} ${x.title}`)
    seen.add(x.slug as string)
  }
  data.rules = rl.map((x, n) => ({
    slug: x.slug,
    name: x.title,
    source: x.source,
    chapter: x.chapter,
    order: n,
    body: x.body,
  }))
  return data
}

if (import.meta.main) {
  const [pdf, outdir] = process.argv.slice(2) as [string, string]
  const data = normalize(pdf)
  mkdirSync(outdir, { recursive: true })
  for (const [name, items] of Object.entries(data)) {
    writeFileSync(join(outdir, `${name}.json`), `${JSON.stringify(items, null, 2)}\n`)
    console.log(`${name}: ${items.length}`)
  }
}
