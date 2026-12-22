/** What Demiplane's PDF says of gear: names matched to the SRD's, and the weapons in the inventory. */
import { type Character, type Item, item } from './character'
import { ARMOR, CONSUMABLES, ITEMS, WEAPONS } from './data'
import { MAX_CARRIED } from './hands'
import { withoutOne } from './selfCare'

/** Form fields by name: text fields as strings, checkboxes as true or false. */
export type PdfFields = Record<string, string | boolean>

/** Names compared the way the PDF writes them: it drops apostrophes and accents. */
export const norm = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

export function byName<T extends { name: string }>(list: T[], name: string): T | undefined {
  const n = norm(name)
  return n ? list.find(x => norm(x.name) === n) : undefined
}

export const text = (f: PdfFields, key: string) => {
  const v = f[key]
  return typeof v === 'string' ? v.trim() : ''
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * What an SRD weapon, armor, item or consumable does, for its note in Inventory:
 * the PDF names what is carried but not what it does. Empty when it isn't SRD.
 */
export function srdNote(name: string): string {
  const w = byName(WEAPONS, name)
  if (w)
    return [
      `${cap(w.trait)} ${w.range}`,
      `${w.damage.dice} ${cap(w.damage.type)}`,
      w.burden,
      w.feature ? `${w.feature.name}: ${w.feature.text}` : ''
    ]
      .filter(Boolean)
      .join(', ')
  const a = byName(ARMOR, name)
  if (a)
    return [
      `Armor ${a.baseScore}`,
      `Thresholds ${a.thresholds.major}/${a.thresholds.severe}`,
      a.feature ? `${a.feature.name}: ${a.feature.text}` : ''
    ]
      .filter(Boolean)
      .join(', ')
  return byName([...ITEMS, ...CONSUMABLES], name)?.text ?? ''
}

/**
 * The PDF's Inventory Weapons: the SRD's become carried weapons, and any other an item in
 * the bag with its line as a note.
 */
export function carriedWeapons(f: PdfFields, c: Character, extra: Item[]): void {
  for (const key of Object.keys(f).filter(k => k.startsWith('inventory_weapon_name.'))) {
    const name = text(f, key)
    if (!name) continue
    const known = byName(WEAPONS, name)
    if (known && (c.carried ?? []).length < MAX_CARRIED) {
      c.carried = [...(c.carried ?? []), known.slug]
      const listed = extra.findIndex(x => norm(x.name) === norm(name))
      if (listed >= 0) extra.splice(0, extra.length, ...withoutOne(extra, listed))
      continue
    }
    const i = key.split('.')[1]
    const line =
      [
        text(f, `inventory_weapon_trait.${i}`),
        text(f, `inventory_weapon_damage.${i}`),
        text(f, `inventory_weapon_feature.${i}`)
      ]
        .filter(s => s && s !== '-')
        .join(', ') || srdNote(name)
    const held = extra.find(x => norm(x.name) === norm(name))
    if (held) Object.assign(held, item(held.name, line, held.qty))
    else extra.push(item(name, line))
  }
}
