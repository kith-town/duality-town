/**
 * Keeping the GM's campaign and its live table the same, when the GM may have
 * several devices open and the Discord bot adds Fear. What changed on this
 * device goes to the room; what changed at the room comes into the campaign.
 * Which of the two it was is told by the value both last had (`agreed`), kept
 * in this browser so it holds across a reload.
 */
import { merge3 } from 'kithtown/saving'
import { derive } from '../builder/character'
import { seatCharacters } from '../builder/party'
import { readClientMessage, type Seat } from '../table/protocol'
import type { Campaign, PartyMember } from './campaign'

const FIELDS = ['name', 'fear', 'countdowns', 'rules'] as const
type Field = (typeof FIELDS)[number]
export type Shared = Pick<Campaign, Field>

/** Each shared value as JSON: what both sides last had, and what this device sent since. */
export type Agreed = Partial<Record<Field, string>>
export type Sent = Partial<Record<Field, string[]>>

export type Step = {
  /** Values to send to the room, checked as it checks them. */
  send: Partial<Shared>
  /** Values to take from the room. */
  adopt: Partial<Shared>
  agreed: Agreed
  sent: Sent
}

/** `value` as the room would keep it (a long name cut short), or undefined if it would refuse it. */
function asKept<F extends Field>(field: F, value: Shared[F]): Shared[F] | undefined {
  const m = readClientMessage(JSON.stringify({ type: field, [field]: value }))
  return m === null ? undefined : (m as unknown as Shared)[field]
}

/**
 * One look at both sides. Where the two have never agreed (a new table, a new
 * device) the campaign's value goes to the room, once `current`: this device
 * has read the account's copy. The name of a campaign that Kith.town keeps (`linked`) only
 * comes in. Exported for the tests: no storage, no socket.
 */
export function step(
  mine: Shared,
  room: Shared,
  agreed: Agreed,
  sent: Sent,
  current: boolean,
  linked = false
): Step {
  const out: Step = { send: {}, adopt: {}, agreed: { ...agreed }, sent: { ...sent } }
  const look = <F extends Field>(f: F) => {
    const kept = asKept(f, mine[f])
    if (kept === undefined) return
    const here = JSON.stringify(kept)
    const there = JSON.stringify(room[f])
    const was = agreed[f]
    const going: string[] = sent[f] ?? []
    const last = going.at(-1)
    const agree = (value: string) => {
      out.agreed[f] = value
      delete out.sent[f]
    }
    const adopt = () => {
      out.adopt[f] = room[f]
      agree(there)
    }
    if (linked && f === 'name') return here === there ? agree(here) : adopt()
    if (here === there && (last === undefined || last === here)) return agree(here)
    if (last === undefined) {
      if (was === undefined && !current) return
      if (here === was) return adopt()
    }
    if (last !== here) {
      out.send[f] = kept
      out.sent[f] = [...going, here]
      return
    }
    // Sent, and not back yet. Another device's value landing meanwhile stands until it is.
    if (there !== was && !going.includes(there)) adopt()
  }
  for (const f of FIELDS) look(f)
  return out
}

/**
 * The party with the table's seats as they are now, or null when nothing
 * changes. A player who left stays in it by name and level; one the GM is
 * removing goes. A seat's entry has the same id on every device, so two devices
 * adding it at once add it once.
 */
export function seatedParty(
  party: PartyMember[],
  seats: Seat[],
  leaving: (account: string) => boolean
): PartyMember[] | null {
  const chars = seatCharacters(seats)
  const out: PartyMember[] = []
  const held = new Set<string>()
  let changed = false
  for (const m of party) {
    if (!m.seat) {
      out.push(m)
      continue
    }
    const seat = seats.find(s => s.accountId === m.seat)
    if (held.has(m.seat) || (!seat && leaving(m.seat))) {
      changed = true
      continue
    }
    held.add(m.seat)
    if (!seat) {
      changed = true
      const { seat: _, ...rest } = m
      out.push(rest)
      continue
    }
    const ch = chars.get(m.seat)
    const name = ch?.name || seat.name || m.name
    const level = ch ? derive(ch).level : m.level
    if (name !== m.name || level !== m.level) changed = true
    out.push(name === m.name && level === m.level ? m : { ...m, name, level })
  }
  for (const s of seats) {
    if (held.has(s.accountId) || leaving(s.accountId)) continue
    const ch = chars.get(s.accountId)
    const member: PartyMember = {
      id: `seat-${s.accountId}`,
      name: ch?.name || s.name,
      level: ch ? derive(ch).level : 1,
      characterId: null,
      seat: s.accountId
    }
    // Back after leaving: the entry they left by name is theirs again.
    const left = out.findIndex(m => m.id === member.id)
    if (left === -1) out.push(member)
    else out[left] = member
    changed = true
  }
  return changed ? out : null
}

const key = (campaignId: string) => `duality.campaigns.agreed.${campaignId}`

/**
 * Each page goes by its own: another tab's agreement is about a campaign this
 * tab may not have read yet. Storage carries it over a reload.
 */
const held = new Map<string, { table: string; agreed: Agreed }>()

/** What this page last agreed with `table`, the campaign's live table; nothing for another one. */
export function readAgreed(campaignId: string, table: string): Agreed {
  let last = held.get(campaignId)
  if (!last)
    try {
      last = JSON.parse(localStorage.getItem(key(campaignId)) ?? 'null') ?? undefined
    } catch {
      // Unreadable or blocked: as if they never agreed.
    }
  return last?.table === table && last.agreed ? last.agreed : {}
}

export function writeAgreed(campaignId: string, table: string, agreed: Agreed): void {
  held.set(campaignId, { table, agreed })
  try {
    localStorage.setItem(key(campaignId), JSON.stringify({ table, agreed }))
  } catch {
    // Storage is full or blocked: this page still knows it.
  }
}

/** The campaigns whose live table this page is connected to, and whether its Fear is in step there. */
const following = new Map<string, boolean>()
/** `inStep` is null once the page is no longer connected. */
export function follow(campaignId: string, inStep: boolean | null): void {
  if (inStep === null) following.delete(campaignId)
  else following.set(campaignId, inStep)
}
export const isLive = (campaignId: string): boolean => following.has(campaignId)

/**
 * Two edits of one campaign. While this page is in step with the live table, its Fear
 * is the table's: the GM's spending and the bot's giving are already added up
 * there, and the account's number may lack the first.
 */
export function mergeCampaign(base: Campaign, later: Campaign, earlier: Campaign): Campaign {
  const merged = merge3(base, later, earlier)
  const fear = following.get(base.id) ? held.get(base.id)?.agreed.fear : undefined
  return fear === undefined ? merged : { ...merged, fear: JSON.parse(fear) as number }
}

/** The campaign's copy leaves this browser. */
export function forgetAgreed(campaignId: string): void {
  held.delete(campaignId)
  try {
    localStorage.removeItem(key(campaignId))
  } catch {
    // Storage is blocked: nothing was kept.
  }
}
