/**
 * A sitting: the play that follows the GM's "Start session", as the room sees it
 * (docs/adr/006-kith-managed-tables.md). Once it is over, Kith.town is told when it was and who was
 * at it, never what was rolled, and asks the GM for the recap and the next date.
 */

import type { SitePlay, ToldKith } from 'kithtown/kith/worker'
import type { RoomSql } from 'kithtown/kith/worker/rooms'
import type { ClientMessage } from '../../table/protocol'
import type { Meta } from './schema'

/** Nothing for this long ends a sitting. */
export const QUIET_MS = 2 * 60 * 60_000
/** Shorter than this, the button was only being tried. */
const SHORTEST_MS = 30 * 60_000
/** Kith.town takes none longer than this, or that ended longer ago than that. */
const LONGEST_MS = 24 * 60 * 60_000
const KEPT_MS = 14 * 24 * 60 * 60_000
/** How long until Kith.town is told again, when it couldn't be. */
const AGAIN_MS = 60 * 60_000
/** How long after a campaign's first copy its last sitting is told. */
export const SOON_MS = 60_000

/** From when to when, and whose accounts; the first is the GM who started it. */
export type Sitting = { from: number; to: number; who: string[] }

/** The marks that play alone moves: a rest or a new session on the sheet also gives Hope and uses back. */
const marksOf = (character: unknown): { id: unknown; marks: string } | null => {
  const { id, play } = (character ?? {}) as { id?: unknown; play?: Record<string, unknown> }
  return play ? { id, marks: JSON.stringify([play.hp, play.stress, play.armor]) } : null
}

export class Sittings {
  constructor(private readonly sql: RoomSql) {}

  /** Those Kith.town has yet to hear of, oldest first: the last may still be on. */
  all(): Sitting[] {
    const row = this.sql.exec<{ value: string }>("select value from meta where key = 'sittings'")[0]
    return row ? (JSON.parse(row.value) as Meta['sittings']) : []
  }

  private keep(sittings: Sitting[]): void {
    this.sql.exec(
      `insert into meta (key, value) values ('sittings', ?)
       on conflict (key) do update set value = excluded.value`,
      JSON.stringify(sittings)
    )
  }

  /** Whether `m` is somebody playing. Asked before the room takes it, whose copy of the sheet it is read against. */
  isPlay(accountId: string, m: ClientMessage): boolean {
    return m.type === 'character'
      ? this.marks(accountId, m.character)
      : ['roll', 'fear', 'took', 'countdowns'].includes(m.type)
  }

  /** Whether `character` is the one the player's seat holds, with other marks. */
  marks(accountId: string, character: unknown): boolean {
    const held = this.sql.exec<{ character: string | null }>(
      'select character from seats where account_id = ?',
      accountId
    )[0]?.character
    const was = held ? marksOf(JSON.parse(held)) : null
    const is = marksOf(character)
    // Another character brought is not one played.
    return was !== null && is !== null && was.id === is.id && was.marks !== is.marks
  }

  /** The GM started a session. Pressed again in the middle of one somebody has played in, it goes on. */
  start(gm: string, now: number): void {
    const all = this.all()
    const last = all.at(-1)
    if (last && isOn(last, now)) {
      if (last.who.length > 1) {
        this.played(gm, now)
        return
      }
      all.pop()
    }
    this.keep([...all, { from: now, to: now, who: [gm] }])
  }

  /** Somebody played, which counts while a sitting is on: by name, or the GM, who is in it already. */
  played(accountId: string | null, now: number): void {
    const all = this.all()
    const on = all.at(-1)
    if (!on || !isOn(on, now)) return
    const who = accountId === null ? on.who : [...new Set([...on.who, accountId])]
    this.keep([...all.slice(0, -1), { ...on, to: now, who }])
  }

  /** An account deleted here. */
  forget(accountId: string): void {
    const all = this.all()
    if (all.some(({ who }) => who.includes(accountId)))
      this.keep(all.map(one => ({ ...one, who: one.who.filter(id => id !== accountId) })))
  }

  /** Tell Kith.town of those that are over, by `tell`. When to come back to the rest, or null. */
  async tell(tell: (play: SitePlay) => Promise<ToldKith>, now: number): Promise<number | null> {
    for (const { from, to, who } of this.all().filter(one => !isOn(one, now))) {
      const none = who.length < 2 || to - from < SHORTEST_MS || now - to > KEPT_MS
      const said = none
        ? 'told'
        : await tell({ startsAt: Math.floor(from / 1000), endsAt: Math.floor(to / 1000), who })
      if (said === 'away') return now + AGAIN_MS
      // `alone`: kept, for when the campaign is linked. Read again: play goes on while Kith.town is told.
      if (said === 'told') this.keep(this.all().filter(one => one.from !== from))
    }
    const next = this.all().map(one => (isOn(one, now) ? overAt(one) : one.to + KEPT_MS + 1))
    return next.length > 0 ? Math.min(...next) : null
  }
}

/** When a sitting is over, if nobody plays again. */
const overAt = ({ from, to }: Sitting): number => Math.min(to + QUIET_MS, from + LONGEST_MS)

const isOn = (sitting: Sitting, now: number): boolean => now < overAt(sitting)
