import {
  at,
  bodyMd,
  features,
  found,
  int,
  isLabelStart,
  isUpper,
  type Line,
  mergeHeads,
  paragraphs,
  paraMd,
  S,
  slugify,
  strip,
  titlecase,
  two,
  words,
} from './srdlib'

const CLASSES = new Set([
  'ASSASSIN',
  'BARD',
  'BRAWLER',
  'DRUID',
  'GUARDIAN',
  'RANGER',
  'ROGUE',
  'SERAPH',
  'SORCERER',
  'WARLOCK',
  'WARRIOR',
  'WITCH',
  'WIZARD',
])
const SPECIAL = new Set([
  'MARTIAL STANCES',
  'BEASTFORM OPTIONS',
  'RANGER COMPANION',
  'WORKING WITH YOUR COMPANION',
  'LEVELING UP YOUR COMPANION',
])
const src = (l: Line): Source => ({ book: 'SRD 2.0', page: l.page })

export interface Source {
  book: string
  page: number
}
export type Entity = Record<string, unknown>
export interface Special {
  title: string
  class?: string
  source: Source
  lines?: Line[]
  body?: string
}

export const head = (l: Line): string => strip(l.text.replace(new RegExp(`${S}+`, 'g'), ' '))

type Mode = [Entity, string] | undefined

export function parse(pages: readonly Line[][]): [Entity[], Entity[], Special[]] {
  let lines = mergeHeads(pages.slice(8, 31).flat())
  const start = found(
    lines.findIndex((l) => l.kind.startsWith('H') && head(l) === 'ASSASSIN'),
    'the ASSASSIN heading',
  )
  lines = lines.slice(start)
  const classes: Entity[] = []
  const subclasses: Entity[] = []
  const specials: Special[] = []
  let cls: Entity | undefined
  let sub: Entity | undefined
  let mode: Mode
  let buf: Line[] = []

  const flush = (): void => {
    if (mode) {
      const [target, key] = mode
      if (key === 'description') target.description = bodyMd(buf)
      else if (key === 'spellcast')
        target.spellcastTrait = strip(buf.map((l) => l.text).join(' ')).toLowerCase()
      else if (key === 'hopeFeature')
        target.hopeFeature = at(features(buf, false), 0, 'a Hope Feature')
      else if (['classFeatures', 'foundation', 'specialization', 'mastery'].includes(key))
        target[key] = features(buf, false)
      else if (key === 'backgroundQuestions' || key === 'connections') {
        const ps = paragraphs(buf).map(paraMd)
        target[key] = ps.filter((p) => p.startsWith('- ')).map((p) => p.slice(2))
      } else if (key === 'special') target.lines = buf
    }
    buf = []
  }

  for (const l of lines) {
    const t = head(l)
    const k = l.kind
    if (
      (k.startsWith('H') && SPECIAL.has(t)) ||
      (mode && mode[1] === 'special' && k.startsWith('H') && !CLASSES.has(t))
    ) {
      if (SPECIAL.has(t)) {
        flush()
        const c = cls as Entity
        const sp: Special = { title: titlecase(t), class: c.slug as string, source: src(l) }
        specials.push(sp)
        if (!c.sections) c.sections = []
        ;(c.sections as Special[]).push(sp)
        mode = [sp as unknown as Entity, 'special']
        continue
      }
    }
    if (
      mode &&
      mode[1] === 'special' &&
      !(k.startsWith('H') && (CLASSES.has(t) || t.endsWith(' SUBCLASSES')))
    ) {
      buf.push(l)
      continue
    }
    if (k.startsWith('H') && t.endsWith(' SUBCLASSES')) {
      flush()
      mode = undefined
      continue
    }
    if (k.startsWith('H') && k !== 'H7') {
      flush()
      if (CLASSES.has(t)) {
        cls = { slug: slugify(t), name: titlecase(t), source: src(l), subclasses: [] }
        classes.push(cls)
        sub = undefined
        mode = [cls, 'description']
      } else {
        const c = cls as Entity
        sub = { slug: slugify(t), name: titlecase(t), source: src(l), class: c.slug }
        subclasses.push(sub)
        ;(c.subclasses as string[]).push(sub.slug as string)
        mode = [sub, 'description']
      }
      continue
    }
    if (k.startsWith('B') && !isLabelStart(l)) {
      const m = new RegExp(
        `^(DOMAINS|STARTING EVASION|STARTING HIT ?POINTS|CLASS ITEMS)${S}*[–-]${S}*([^]*)$`,
      ).exec(t)
      flush()
      const c = cls as Entity
      if (m) {
        const [, key, val] = m as unknown as [string, string, string]
        mode = undefined
        if (key === 'DOMAINS') c.domains = val.split(new RegExp(`${S}*&${S}*`)).map(slugify)
        else if (key === 'STARTING EVASION') c.startingEvasion = int(val)
        else if (key.startsWith('STARTING HIT')) c.startingHitPoints = int(val)
        else {
          c.classItems = val
          mode = [c, 'items']
        }
        continue
      }
      if (t.includes('HOPE FEATURE')) mode = [c, 'hopeFeature']
      else if (t.startsWith('CLASS FEATURE')) mode = [c, 'classFeatures']
      else if (t.startsWith('SPELLCAST')) mode = [sub as Entity, 'spellcast']
      else if (t.startsWith('FOUNDATION')) mode = [sub as Entity, 'foundation']
      else if (t.startsWith('SPECIALIZATION')) mode = [sub as Entity, 'specialization']
      else if (t.startsWith('MASTERY')) mode = [sub as Entity, 'mastery']
      else if (t.startsWith('BACKGROUND')) mode = [c, 'backgroundQuestions']
      else if (t.startsWith('CONNECTIONS')) mode = [c, 'connections']
      else throw new Error(`unknown heading ${JSON.stringify(t)} p${l.page}`)
      continue
    }
    if (mode && mode[1] === 'items') {
      const c = cls as Entity
      c.classItems = `${c.classItems} ${t}`
      continue
    }
    buf.push(l)
  }
  flush()
  return [classes, subclasses, specials]
}

/** The Beastform Options section to one entity per form. */
export function beastforms(special: Special): Entity[] {
  const out: Entity[] = []
  let tier: number | undefined
  let cur: (Entity & { _lines: Line[] }) | undefined
  for (const l of special.lines ?? []) {
    const t = head(l)
    const m = /^TIER (\d)$/.exec(t)
    if (m) {
      tier = Number(m[1])
      continue
    }
    if (l.kind === 'B11' && isUpper(t) && tier) {
      cur = {
        slug: slugify(t),
        name: titlecase(t),
        source: { book: 'SRD 2.0', page: l.page },
        tier,
        _lines: [],
      }
      out.push(cur)
      continue
    }
    if (cur) cur._lines.push(l)
  }
  for (const b of out) {
    const ls = b._lines as Line[]
    delete b._lines
    const rest: Line[] = []
    for (const l of ls) {
      const t = strip(l.text)
      if (/^\(.*\)$/.test(t))
        b.examples = t.slice(1, -1).replaceAll(', etc.', '').replaceAll(' etc.', '')
      else if (t.includes('|') && t.includes('Evasion')) {
        const [a, e] = two(
          t.split('|').map((x) => strip(x)),
          t,
        )
        const cut = found(a.lastIndexOf(' '), `a trait and bonus in ${t}`)
        b.traitBonus = {
          trait: a.slice(0, cut).toLowerCase(),
          bonus: int(a.slice(cut + 1)),
        }
        b.evasionBonus = int(at(words(e), -1, t))
      } else if (
        l.runs.filter((r) => strip(r.text)).every((r) => r.italic) &&
        / (phy|mag)$/.test(t)
      ) {
        const rng = (
          /(Very Close|Very Far|Melee|Close|Far)/.exec(t) as RegExpExecArray
        )[1] as string
        const restT = words(t.replaceAll(rng, ''))
        b.attack = {
          range: rng,
          trait: at(restT, 0, t).toLowerCase(),
          damage: at(restT, 1, t),
          damageType: at(restT, 2, t) === 'phy' ? 'physical' : 'magic',
        }
      } else if (t.startsWith('Gain advantage on:'))
        b.advantages = (t.split(':').slice(1).join(':') as string).split(',').map((x) => strip(x))
      else rest.push(l)
    }
    b.features = features(rest, false)
  }
  return out
}
