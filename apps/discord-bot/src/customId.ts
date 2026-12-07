/**
 * Button ids. A button carries everything its press needs, so the bot keeps no
 * state: a re-roll carries the request and its roller, a "Post to channel"
 * carries the result it posts. Discord caps an id at 100 characters; a button
 * whose id won't fit is left off (components.ts).
 *
 * Posted buttons live forever. Never reuse a retired action name; add it to
 * RETIRED so an old button says so.
 */
import type { Advantage, DualityRequest, DualityResult } from './duality'
import type { LootTable } from './reference'
import { LOOT_TABLES } from './reference'

export type Press =
  | { action: 'roll'; owner: string; private: boolean; req: DualityRequest }
  | { action: 'post'; result: DualityResult }
  | { action: 'dice'; owner: string; private: boolean; notation: string }
  | { action: 'dpost'; notation: string; total: number; rolls: number[][] }
  | { action: 'loot'; owner: string; private: boolean; table: LootTable; dice: number }
  | { action: 'lpost'; table: LootTable; rolls: number[] }
  | { action: 'show'; key: string }

const RETIRED = new Set<string>()

const adv = (a: Advantage) => (a === 'advantage' ? 'a' : a === 'disadvantage' ? 'd' : '-')
const unadv = (s: string | undefined): Advantage =>
  s === 'a' ? 'advantage' : s === 'd' ? 'disadvantage' : null
const opt = (n: number | null) => (n === null ? '-' : String(n))
const unopt = (s: string | undefined) => (s === undefined || s === '-' ? null : int(s))
const flag = (b: boolean) => (b ? '1' : '0')

function int(s: string | undefined): number | null {
  if (s === undefined || !/^-?\d{1,6}$/.test(s)) return null
  return Number(s)
}

export function encode(p: Press): string {
  switch (p.action) {
    case 'roll':
      return [
        'roll',
        p.owner,
        flag(p.private),
        p.req.modifier,
        adv(p.req.advantage),
        opt(p.req.difficulty),
      ].join(':')
    case 'post': {
      const r = p.result
      return ['post', r.hope, r.fear, r.die, r.modifier, adv(r.advantage), opt(r.difficulty)].join(
        ':',
      )
    }
    case 'dice':
      return ['dice', p.owner, flag(p.private), p.notation].join(':')
    case 'dpost':
      return ['dpost', p.total, p.rolls.map((g) => g.join('.')).join('_'), p.notation].join(':')
    case 'loot':
      return ['loot', p.owner, flag(p.private), p.table, p.dice].join(':')
    case 'lpost':
      return ['lpost', p.table, p.rolls.join('.')].join(':')
    case 'show':
      return ['show', p.key].join(':')
  }
}

const isTable = (s: string | undefined): s is LootTable => LOOT_TABLES.some((t) => t.value === s)

/** A pressed button's id, read back; a reason string when it can't be. */
export function decode(id: string): Press | string {
  const [action, ...f] = id.split(':')
  if (!action || RETIRED.has(action)) return 'This button is no longer supported.'
  const bad = 'This button can’t be read.'
  switch (action) {
    case 'roll': {
      const modifier = int(f[2])
      if (!f[0] || modifier === null) return bad
      return {
        action,
        owner: f[0],
        private: f[1] === '1',
        req: { modifier, advantage: unadv(f[3]), difficulty: unopt(f[4]) },
      }
    }
    case 'post': {
      const [hope, fear, die, modifier] = f.slice(0, 4).map(int)
      if (hope == null || fear == null || die == null || modifier == null) return bad
      return {
        action,
        result: { hope, fear, die, modifier, advantage: unadv(f[4]), difficulty: unopt(f[5]) },
      }
    }
    case 'dice': {
      const notation = f.slice(2).join(':')
      if (!f[0] || !notation) return bad
      return { action, owner: f[0], private: f[1] === '1', notation }
    }
    case 'dpost': {
      const total = int(f[0])
      const notation = f.slice(2).join(':')
      if (total === null || !f[1] || !notation) return bad
      const rolls = f[1].split('_').map((g) => g.split('.').map(Number))
      if (rolls.flat().some((n) => !Number.isFinite(n))) return bad
      return { action, total, rolls, notation }
    }
    case 'loot': {
      const dice = int(f[3])
      if (!f[0] || !isTable(f[2]) || dice === null) return bad
      return { action, owner: f[0], private: f[1] === '1', table: f[2], dice }
    }
    case 'lpost': {
      const rolls = (f[1] ?? '').split('.').map(Number)
      if (!isTable(f[0]) || rolls.some((n) => !Number.isInteger(n) || n < 1 || n > 12)) return bad
      return { action, table: f[0], rolls }
    }
    case 'show':
      return f.length ? { action, key: f.join(':') } : bad
    default:
      return 'This button is no longer supported.'
  }
}
