/**
 * What a mark on the sheet changed, in a line a player reads in the Undo toast:
 * "Marked 2 Hit Points", "Spent a Hope · Used Rally". Pure, so it can be tested
 * without the sheet.
 */

import type { Item, Play } from './character'
import { START_FAVOR } from './classPools'
import { picksSaid } from './featurePicks'
import { HAND_STATS, type HandBonus } from './handBonus'
import { signed } from './stats'

/** Names a key the sheet stores: a card slug, a use's owner ("card:book-of-ava", "class:Rally"). */
export type Namer = (owner: string) => string | undefined

const plural = (n: number, one: string, many = `${one}s`) =>
  n === 1 ? `${/^[AEIOU]/.test(one) ? 'an' : 'a'} ${one}` : `${n} ${many}`

/** "Marked 2 Hit Points" or "Cleared a Hit Point". */
function slots(was: number, now: number, one: string, many?: string): string | null {
  if (now === was) return null
  return `${now > was ? 'Marked' : 'Cleared'} ${plural(Math.abs(now - was), one, many)}`
}

const sameList = (a: readonly unknown[] = [], b: readonly unknown[] = []) =>
  a.length === b.length && a.every((x, i) => x === b[i])

const added = <T>(was: readonly T[] = [], now: readonly T[] = []) =>
  now.filter(x => !was.includes(x))
const removed = <T>(was: readonly T[] = [], now: readonly T[] = []) => added(now, was)

/** A key's readable name: "hope-feature" reads "Hope feature", "class:Rally" reads "Rally". */
function nameOf(owner: string, named: Namer): string {
  const known = named(owner)
  if (known) return known
  if (owner === 'hope-feature') return 'Hope feature'
  if (owner.endsWith(':Stance Fighter') || owner === 'focus') return 'Focus'
  const rest = owner.includes(':') ? owner.slice(owner.lastIndexOf(':') + 1) : owner
  return rest.replace(/-/g, ' ').replace(/^./, x => x.toUpperCase())
}

/** A spent use's owner: "rest:card:book-of-ava#0" belongs to "card:book-of-ava". */
const useOwner = (key: string) => key.slice(key.indexOf(':') + 1).replace(/#\d+$/, '')

const join = (names: string[]) =>
  names.length <= 2
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

function gold(was: Play['gold'], now: Play['gold']): string | null {
  const parts = (
    [
      ['handfuls', 'handful'],
      ['bags', 'bag'],
      ['chest', 'chest']
    ] as const
  ).flatMap(([k, one]) => {
    const n = (now?.[k] ?? 0) - (was?.[k] ?? 0)
    return n ? [`${n > 0 ? '+' : '−'}${Math.abs(n)} ${Math.abs(n) === 1 ? one : `${one}s`}`] : []
  })
  return parts.length ? `Gold ${parts.join(', ')}` : null
}

function inventory(was: Item[] = [], now: Item[] = []): string[] {
  const names = (l: Item[]) => l.map(i => i.name)
  const got = added(names(was), names(now))
  const gone = removed(names(was), names(now))
  const lines = [
    ...got.map(n => `Added ${n || 'an item'}`),
    ...gone.map(n => `Removed ${n || 'an item'}`)
  ]
  for (const i of now) {
    const before = was.find(x => x.name === i.name)
    if (before && before.qty !== i.qty) lines.push(`${i.name || 'Item'}: ${before.qty} → ${i.qty}`)
  }
  if (!lines.length && !sameList(was, now)) lines.push('Inventory updated')
  return lines
}

/**
 * The lines one mark adds up to. `was` is the sheet before; `patch` is what the
 * mark set. Fields the patch leaves out did not change.
 */
export function describeMarks(was: Play, patch: Partial<Play>, named: Namer = () => undefined) {
  const lines: string[] = []
  const has = <K extends keyof Play>(k: K): boolean => k in patch && patch[k] !== was[k]
  const now = { ...was, ...patch }

  if (has('hp')) lines.push(slots(was.hp, now.hp, 'Hit Point') ?? '')
  if (has('stress')) lines.push(slots(was.stress, now.stress, 'Stress', 'Stress') ?? '')
  if (has('armor')) lines.push(slots(was.armor, now.armor, 'Armor Slot') ?? '')
  if (has('hope')) {
    const n = now.hope - was.hope
    lines.push(`${n > 0 ? 'Gained' : 'Spent'} ${plural(Math.abs(n), 'Hope', 'Hope')}`)
  }
  if (has('companionStress'))
    lines.push(`Companion: ${slots(was.companionStress, now.companionStress, 'Stress', 'Stress')}`)
  if (has('conditions')) {
    for (const x of added(was.conditions, now.conditions)) lines.push(`Now ${x}`)
    for (const x of removed(was.conditions, now.conditions)) lines.push(`No longer ${x}`)
  }
  if (has('gold')) lines.push(gold(was.gold, now.gold) ?? '')
  if (has('inventory')) lines.push(...inventory(was.inventory, now.inventory))
  if (has('spent')) {
    for (const x of added(was.spent, now.spent)) lines.push(`Crossed off ${x}`)
    for (const x of removed(was.spent, now.spent)) lines.push(`Got back ${x}`)
  }
  if (has('vault')) {
    const into = added(was.vault, now.vault).map(s => nameOf(`card:${s}`, named))
    const out = removed(was.vault, now.vault).map(s => nameOf(`card:${s}`, named))
    if (into.length) lines.push(`Moved ${join(into)} to the vault`)
    if (out.length) lines.push(`Moved ${join(out)} to the loadout`)
  }
  if (has('used')) {
    const on = added(was.used, now.used).map(k => nameOf(useOwner(k), named))
    const off = removed(was.used, now.used).map(k => nameOf(useOwner(k), named))
    if (on.length) lines.push(`Used ${join([...new Set(on)])}`)
    if (off.length) lines.push(`${join([...new Set(off)])} ready again`)
  }
  if (has('counters')) {
    const keys = new Set([...Object.keys(was.counters ?? {}), ...Object.keys(now.counters ?? {})])
    for (const k of keys) {
      // Favor starts at 3 before it is first marked (SRD p.26).
      const start = k.endsWith(':Favor') ? START_FAVOR : 0
      const a = was.counters?.[k] ?? start
      const b = now.counters?.[k] ?? start
      if (a !== b) lines.push(`${nameOf(k, named)}: ${a} → ${b}`)
    }
  }
  if (has('stance') && (now.stance || was.stance))
    lines.push(
      now.stance
        ? `Shifted into ${nameOf(now.stance, named)} stance`
        : `Dropped out of ${nameOf(was.stance ?? '', named)} stance`
    )
  if (has('picks')) {
    const of = (p: Play, name: string) => picksSaid(name, p.picks?.[name] ?? [])
    const names = new Set([...Object.keys(was.picks ?? {}), ...Object.keys(now.picks ?? {})])
    for (const name of names) {
      const to = of(now, name)
      if (to !== of(was, name)) lines.push(to ? `${name}: ${to}` : `${name} ended`)
    }
  }
  if (has('contacts')) {
    const met = (l: Play['contacts'] = []) => l.map(k => k.name)
    const fresh = added(met(was.contacts), met(now.contacts))
    const gone = removed(met(was.contacts), met(now.contacts))
    lines.push(...fresh.map(n => `Added ${n}`), ...gone.map(n => `Removed ${n}`))
    if (!fresh.length && !gone.length) lines.push('Contact updated')
  }
  if (has('prayer')) {
    const faces = (l: number[] | undefined) => (l?.length ? l.join(', ') : 'none')
    lines.push(`Prayer Dice: ${faces(now.prayer)}`)
  }
  if (has('feed')) lines.push(`Feed: ${was.feed} → ${now.feed}`)
  if (has('beastform'))
    lines.push(
      now.beastform
        ? `Took ${nameOf(`beastform:${now.beastform}`, named)} form`
        : 'Dropped Beastform'
    )
  else if (has('beastTrait') || has('beastBase')) lines.push('Beastform changed')
  if (has('shortRests') && now.shortRests === 0 && !lines.length) lines.push('Rest count reset')
  if (has('scars')) {
    const n = now.scars.length - was.scars.length
    lines.push(n > 0 ? 'Took a scar' : n < 0 ? 'Healed a scar' : 'Scar noted')
  }
  if (has('rules')) {
    const keys = new Set([...Object.keys(was.rules ?? {}), ...Object.keys(now.rules ?? {})])
    for (const k of keys) {
      const a = was.rules?.[k] ?? 0
      const b = now.rules?.[k] ?? 0
      if (a !== b) lines.push(`${nameOf(k, named)}: ${a} → ${b}`)
    }
  }
  if (has('projects')) {
    const ids = (l: Play['projects']) => (l ?? []).map(p => p.id)
    const fresh = added(ids(was.projects), ids(now.projects))
    const gone = removed(ids(was.projects), ids(now.projects))
    const label = (id: string, l: Play['projects']) => l.find(p => p.id === id)?.name || 'a project'
    for (const id of fresh) lines.push(`Started ${label(id, now.projects)}`)
    for (const id of gone) lines.push(`Removed ${label(id, was.projects)}`)
    for (const p of now.projects ?? []) {
      const before = was.projects?.find(x => x.id === p.id)
      if (before && before.value !== p.value)
        lines.push(`${p.name || 'Project'}: ${before.value} → ${p.value} left`)
    }
    if (!fresh.length && !gone.length && !lines.some(l => l.includes('left')))
      lines.push('Project updated')
  }
  if (has('bonuses')) {
    const of = (p: Partial<Play>) => p.bonuses ?? []
    const said = (b: HandBonus) => `${signed(b.value)} ${HAND_STATS[b.stat]}`
    const without = (list: HandBonus[], ids: HandBonus[]) =>
      list.filter(b => !ids.some(x => x.id === b.id))
    for (const b of without(of(now), of(was))) lines.push(said(b))
    for (const b of without(of(was), of(now))) lines.push(`${said(b)} removed`)
  }
  return lines.filter(Boolean)
}

/** The toast's one line: the first few changes, then how many more. */
export function summarize(lines: string[], max = 3): string {
  if (!lines.length) return 'Sheet updated'
  if (lines.length <= max) return lines.join(' · ')
  return `${lines.slice(0, max).join(' · ')} · ${lines.length - max} more`
}
