/**
 * Button ids, on the kit's scheme (`kithtown/bot` `customIds`): `<action>:<payload>`.
 * A button carries everything its press needs, so the bot keeps no state: a
 * re-roll carries the request and its roller, a "Post to channel" carries the
 * result it posts. Discord caps an id at 100 characters; an id that won't fit
 * comes back null and its button is left off.
 *
 * The ids predate the kit and have no namespace; the kit reads them as written,
 * so every button already posted still answers. Posted buttons live forever:
 * never reuse a retired action name; list it in `retired` so an old button says so.
 */
import { customIds, readInt } from 'kithtown/bot'
import type { Advantage, DualityRequest, DualityResult } from './duality'
import type { LootTable } from './reference'
import { LOOT_TABLES } from './reference'

const ids = customIds({
  actions: ['roll', 'post', 'dice', 'dpost', 'loot', 'lpost', 'show', 'xpress', 'xlift'],
  retired: []
})

export type Press =
  | { action: 'roll'; owner: string; private: boolean; req: DualityRequest }
  | { action: 'post'; result: DualityResult }
  | { action: 'dice'; owner: string; private: boolean; notation: string }
  | { action: 'dpost'; notation: string; total: number; rolls: number[][] }
  | { action: 'loot'; owner: string; private: boolean; table: LootTable; dice: number }
  | { action: 'lpost'; table: LootTable; rolls: number[] }
  | { action: 'show'; key: string }
  | { action: 'xpress'; table: string }
  | { action: 'xlift'; table: string; at: number }

const adv = (a: Advantage) => (a === 'advantage' ? 'a' : a === 'disadvantage' ? 'd' : '-')
const unadv = (s: string | undefined): Advantage =>
  s === 'a' ? 'advantage' : s === 'd' ? 'disadvantage' : null
const opt = (n: number | null) => (n === null ? '-' : String(n))
const unopt = (s: string | undefined) => (s === undefined || s === '-' ? null : int(s))
const flag = (b: boolean) => (b ? '1' : '0')

/** A number field, as the ids have always written them (at most six digits). */
const int = (s: string | undefined): number | null =>
  s !== undefined && /^-?\d{1,6}$/.test(s) ? readInt(s) : null

/** A press's id, or null when it would pass Discord's cap: leave the button off. */
export function encode(p: Press): string | null {
  return ids.make(p.action, payloadOf(p))
}

/** The fields after the action, `:`-joined as the ids have always been. */
function payloadOf(p: Press): string {
  switch (p.action) {
    case 'roll':
      return [
        p.owner,
        flag(p.private),
        p.req.modifier,
        adv(p.req.advantage),
        opt(p.req.difficulty)
      ].join(':')
    case 'post': {
      const r = p.result
      return [r.hope, r.fear, r.die, r.modifier, adv(r.advantage), opt(r.difficulty)].join(':')
    }
    case 'dice':
      return [p.owner, flag(p.private), p.notation].join(':')
    case 'dpost':
      return [p.total, p.rolls.map(g => g.join('.')).join('_'), p.notation].join(':')
    case 'loot':
      return [p.owner, flag(p.private), p.table, p.dice].join(':')
    case 'lpost':
      return [p.table, p.rolls.join('.')].join(':')
    case 'show':
      return p.key
    case 'xpress':
      return p.table
    case 'xlift':
      return [p.table, p.at].join(':')
  }
}

const isTable = (s: string | undefined): s is LootTable => LOOT_TABLES.some(t => t.value === s)

/** A pressed button's id, read back; a reason string when it can't be. */
export function decode(id: string): Press | string {
  const parsed = ids.parse(id)
  // Without a namespace an unknown action reads as someone else's; this bot posts
  // only its own buttons, so both are an old button.
  if (parsed.kind !== 'press') return 'This button is no longer supported.'
  const { action, payload } = parsed
  const f = payload === '' ? [] : payload.split(':')
  const bad = 'This button can’t be read.'
  switch (action) {
    case 'roll': {
      const modifier = int(f[2])
      if (!f[0] || modifier === null) return bad
      return {
        action,
        owner: f[0],
        private: f[1] === '1',
        req: { modifier, advantage: unadv(f[3]), difficulty: unopt(f[4]) }
      }
    }
    case 'post': {
      const [hope, fear, die, modifier] = f.slice(0, 4).map(int)
      if (hope == null || fear == null || die == null || modifier == null) return bad
      return {
        action,
        result: { hope, fear, die, modifier, advantage: unadv(f[4]), difficulty: unopt(f[5]) }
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
      const rolls = f[1].split('_').map(g => g.split('.').map(Number))
      if (rolls.flat().some(n => !Number.isFinite(n))) return bad
      return { action, total, rolls, notation }
    }
    case 'loot': {
      const dice = int(f[3])
      if (!f[0] || !isTable(f[2]) || dice === null) return bad
      return { action, owner: f[0], private: f[1] === '1', table: f[2], dice }
    }
    case 'lpost': {
      const rolls = (f[1] ?? '').split('.').map(Number)
      if (!isTable(f[0]) || rolls.some(n => !Number.isInteger(n) || n < 1 || n > 12)) return bad
      return { action, table: f[0], rolls }
    }
    case 'show':
      return payload ? { action, key: payload } : bad
    case 'xpress':
      return payload ? { action, table: payload } : bad
    case 'xlift': {
      // A time in milliseconds, longer than the number fields of a roll.
      const at = /^\d{1,15}$/.test(f[1] ?? '') ? Number(f[1]) : null
      return f[0] && at !== null ? { action, table: f[0], at } : bad
    }
  }
}
