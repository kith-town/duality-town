import type { Entity } from './classes'
import { type Context, cell, int, type Line, S, slugify, strip, tables, two } from './srdlib'

function ctxf(ctx: Context, l: Line): void {
  const t = strip(l.text.replace(new RegExp(`${S}+`, 'g'), ' '))
  const m = /^TIER (\d)/.exec(t)
  if (l.kind.startsWith('H') && m) ctx.tier = Number(m[1])
  if (t.includes('PRIMARY WEAPON')) ctx.slot = 'primary'
  if (t.includes('SECONDARY WEAPON')) ctx.slot = 'secondary'
  if (t === 'Combat Wheelchair') {
    ctx.slot = 'primary'
    ctx.wheelchair = true
  }
  if (l.kind.startsWith('B') && t.includes('Weapons'))
    ctx.damageKind = t.includes('Physical') ? 'physical' : 'magic'
  if (l.kind.startsWith('B') && t.includes('Frame Models')) {
    ctx.frame = (t.split(new RegExp(`${S}+`))[0] as string).toLowerCase()
    ctx.damageKind = t.includes('Arcane') ? 'magic' : 'physical'
  }
  const clear = (): void => {
    for (const k of Object.keys(ctx)) delete ctx[k]
  }
  if (t === 'ARMOR') {
    clear()
    ctx.armor = true
  }
  if (t === 'LOOT' || t === 'ITEMS') {
    clear()
    ctx.loot = 'item'
  }
  if (t === 'CONSUMABLES') {
    clear()
    ctx.loot = 'consumable'
  }
  if (l.kind.startsWith('B') && (t.startsWith('Core Set') || t.startsWith('Additional')))
    ctx.coreSet = t.startsWith('Core')
}

function feature(text: string): { name: string; text: string } | null {
  const md = strip(text)
  if (['', '—', '***—***', '*—*', '-'].includes(md)) return null
  const m = new RegExp(`^\\*\\*\\*([^]+?):\\*\\*\\*${S}*([^]*)$`).exec(md)
  if (m) return { name: strip(m[1] as string), text: strip(m[2] as string) }
  return { name: '', text: md }
}

const DAMAGE: Record<string, string> = {
  phy: 'physical',
  mag: 'magic',
  'phy/mag': 'physical or magic',
}

function damage(s: string): { dice: string; type: string } {
  const m = new RegExp(`^(\\S+)${S}+(phy/mag|phy|mag)$`).exec(strip(s))
  if (!m) throw new Error(`bad damage ${JSON.stringify(s)}`)
  return { dice: m[1] as string, type: DAMAGE[m[2] as string] as string }
}

export function parse(pages: readonly Line[][]): [Entity[], Entity[], Entity[], Entity[]] {
  const lines = pages.slice(54, 84).flat()
  const weapons: Entity[] = []
  const armor: Entity[] = []
  const items: Entity[] = []
  const consumables: Entity[] = []
  for (const [ctx, names, rows] of tables(lines, ctxf)) {
    const H = names.map((n) => n.toLowerCase())
    for (const r of rows) {
      const c: Record<string, string> = {}
      for (const [k, v] of r) c[H[k] as string] = cell(v)
      const source = { book: 'SRD 2.0', page: ((r.get(0) as Line[])[0] as Line).page }
      if (H.includes('trait') && H.includes('damage')) {
        const name = strip((c.name as string).replaceAll('*', ''))
        const w: Entity = {
          slug: slugify(name),
          name,
          source,
          tier: 'tier' in c ? int(c.tier as string) : ctx.tier,
          slot: ctx.slot ?? null,
          trait: (c.trait as string).toLowerCase(),
          range: c.range,
          damage: damage(c.damage as string),
          burden: c.burden,
          feature: feature(c.feature as string),
        }
        if (ctx.wheelchair) w.wheelchair = ctx.frame
        weapons.push(w)
      } else if (H.join(' ').includes('thresholds')) {
        const name = strip((c.name as string).replaceAll('*', ''))
        const th = H.find((k) => k.includes('threshold')) as string
        const sc = H.find((k) => k.includes('score')) as string
        const [maj, sev] = two(
          ((c[th] as string).match(/\d+/g) ?? []).map(int),
          `thresholds of ${name}`,
        )
        armor.push({
          slug: slugify(name),
          name,
          source,
          tier: ctx.tier,
          thresholds: { major: maj, severe: sev },
          baseScore: int(c[sc] as string),
          feature: feature(c.feature as string),
        })
      } else if (H.includes('roll')) {
        const name = strip((c.loot as string).replaceAll('*', ''))
        const e = {
          slug: slugify(name),
          name,
          source,
          roll: int(c.roll as string),
          coreSet: ctx.coreSet ?? true,
          text: c.description,
        }
        ;(ctx.loot === 'item' ? items : consumables).push(e)
      } else console.error('unknown table', names)
    }
  }
  return [weapons, armor, items, consumables]
}
