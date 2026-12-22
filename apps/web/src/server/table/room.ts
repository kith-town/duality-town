/**
 * A live table's state and rules, as plain TypeScript over a small SQL
 * interface (as SU-SRD's rooms, ADR-064 §6), so `bun test` runs it on
 * `bun:sqlite`. The Durable Object (`./durable.ts`) is a thin wrapper that
 * holds the sockets.
 *
 * The room keeps what the table shares now: the campaign's name, Fear, the
 * countdowns and the character each player brought. The GM's campaign itself
 * (encounters, NPCs, notes) stays the GM's, in their browser and account: it
 * never enters the room. Who may connect is the shared database's to say
 * (`src/server/tables.ts`); the room trusts the identity the Worker hands it
 * and enforces roles itself.
 */

import { dumpRoom, type RoomDump, type RoomSql } from 'kithtown/kith/worker/rooms'
import type { Countdown } from '../../campaigns/encounter'
import { emptyRules, type Rules } from '../../campaigns/rulesets'
import {
  type Answer,
  type ClientMessage,
  MAX_FEAR,
  MAX_ROLLS,
  type Role,
  type RollSaid,
  type Seat,
  type StopNow,
  type Suggestion,
  type TableRoll,
  type TableSnapshot
} from '../../table/protocol'
import type { StopAnswered, StopRaised, StopTold } from './pause'

/** The Durable Object's SQLite (the kit's `storageSql`), or `bun:sqlite` in a test. */
export type { RoomSql }

/** Each entry runs once, in order; the room's schema version is how many have run. */
const MIGRATIONS = [
  `create table if not exists meta (key text primary key, value text not null);
   create table if not exists seats (
     account_id text primary key,
     name text not null,
     character text,
     joined_at integer not null
   );`,
  `create table if not exists suggestions (
     id text primary key,
     account_id text not null,
     body text not null,
     at integer not null
   );`,
  `create table if not exists rolls (
     id text primary key,
     body text not null,
     at integer not null
   );
   create table if not exists answers (
     id text primary key,
     account_id text not null,
     applied integer not null,
     at integer not null
   );`
]

/** The most suggestions one player may have waiting. */
export const MAX_SUGGESTIONS = 20

export type Person = { accountId: string; name: string }

/** What a table room offers the Worker over RPC (`./durable.ts`). */
export type TableRoomApi = {
  open(init: Parameters<TableLogic['open']>[0]): void
  seat(player: Person): void
  unseat(accountId: string): void
  assign(accountId: string, character: unknown): void
  addFear(change: number): void
  characterOf(accountId: string): string | null
  ensure(init: Parameters<TableLogic['open']>[0], players: Person[]): void
  stop(player: Person): StopRaised
  stopTold(told: StopTold): StopAnswered
  liftStop(accountId: string, at: number): boolean
  close(): Promise<void>
  sendAway(): void
  rename(name: string): void
}

/** How long Kith.town takes one person's presses for the same one (two minutes), and a little over. */
const KITH_SAME_PRESS_MS = 130_000

/** The least time between two stop sign posts by the site's own bot to one table's channel. */
const STOP_POST_EVERY_MS = 60_000

type Meta = {
  id: string
  name: string
  fear: number
  countdowns: Countdown[]
  rules: Rules
  gm: Person
  /** Sessions the GM has started at this table. */
  session: number
  /** When the last of them started. */
  sessionAt: number
  /** The highest `triggered` posted to Discord per countdown id (`takeMoments`), so none posts twice. */
  posted: Record<string, number>
  /**
   * The stop sign while it is up, and who pressed it (only the GM is ever
   * told). `shared` once it has been more than one person's, whoever has left since.
   */
  stop: { at: number; by: Person[]; shared: boolean } | null
  /** The site's own bot's last stop sign post: when, and whether it went up, and for which pause (its `at`). */
  stopPost: { at: number; up: boolean; pause: number } | null
  /** The last pause this table's Discord was told of, or may have been by Kith.town. */
  stopHeard: { pause: number; how: 'sent' | 'unsure' }
  /** The presses Kith.town took lately, or may have (no `id`): never whose. */
  stopKithIds: {
    id: string | null
    at: number
    pause: number
    /** Whether `pause` is only taken from a press before it that was cut off. */
    guess?: boolean
  }[]
  /** When the last pause to be lifted went up. */
  stopOver: number
}

const onlyBy = (stop: NonNullable<Meta['stop']>, accountId: string): boolean =>
  !stop.shared && stop.by[0]?.accountId === accountId

/** What `apply` did with a message: changed the table, had nothing to change, or refused it. */
export type Applied = 'changed' | 'ignored' | 'refused'

/** How soon after one session starts another press is the same press. */
export const SESSION_AGAIN_MS = 10_000

export class TableLogic {
  constructor(private readonly sql: RoomSql) {
    this.sql.exec('create table if not exists room_schema (version integer not null)')
    const row = this.sql.exec<{ version: number }>('select version from room_schema')[0]
    let version = row?.version ?? 0
    if (!row) this.sql.exec('insert into room_schema (version) values (0)')
    for (; version < MIGRATIONS.length; version++) {
      for (const statement of (MIGRATIONS[version] ?? '').split(';').filter(s => s.trim()))
        this.sql.exec(statement)
      this.sql.exec('update room_schema set version = ?', version + 1)
    }
  }

  private get<K extends keyof Meta>(key: K): Meta[K] | undefined {
    const row = this.sql.exec<{ value: string }>('select value from meta where key = ?', key)[0]
    return row ? (JSON.parse(row.value) as Meta[K]) : undefined
  }

  private set<K extends keyof Meta>(key: K, value: Meta[K]): void {
    this.sql.exec(
      'insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value',
      key,
      JSON.stringify(value)
    )
  }

  /** The table's id, once the GM has opened it. */
  tableId(): string | null {
    return this.get('id') ?? null
  }

  /** Whether the GM has opened this table and not closed it. */
  isOpen(): boolean {
    return this.get('gm') !== undefined
  }

  /**
   * The GM opens the table, or opens it again: the name, Fear and countdowns
   * they hold now become the table's. Seats are kept.
   */
  open(init: {
    id: string
    gm: Person
    name: string
    fear: number
    countdowns: Countdown[]
  }): void {
    // Open already, it has had every rename since; what opens it may be older.
    const named = this.isOpen() && this.get('name')
    this.set('id', init.id)
    this.set('gm', init.gm)
    if (!named) this.set('name', init.name)
    this.set('fear', init.fear)
    this.set('countdowns', init.countdowns)
  }

  /** Kith.town's new name for the campaign; whether an open table's changed (a space the GM is typing is no change). */
  rename(name: string): boolean {
    if (!this.isOpen() || this.get('name')?.trim() === name) return false
    this.set('name', name)
    return true
  }

  /** A player joins (or joins again, with their name as Discord has it now). */
  seat(player: Person, now: number): void {
    this.sql.exec(
      `insert into seats (account_id, name, character, joined_at) values (?, ?, null, ?)
       on conflict (account_id) do update set name = excluded.name`,
      player.accountId,
      player.name,
      now
    )
  }

  /**
   * The id of the character a seated player brought, or null: what their seat's address names to
   * someone outside the campaign (`src/server/appPage.ts`), who is sent to its own sheet.
   */
  characterOf(accountId: string): string | null {
    const row = this.sql.exec<{ character: string | null }>(
      'select character from seats where account_id = ?',
      accountId
    )[0]
    if (!row?.character) return null
    const id = (JSON.parse(row.character) as { id?: unknown }).id
    return typeof id === 'string' ? id : null
  }

  /**
   * A seated player's character, set from their own saved copy by the Worker
   * (`tables.ts`), as their own socket's 'character' message would. False if
   * they are not seated.
   */
  assign(accountId: string, character: unknown): boolean {
    if (this.roleOf(accountId) !== 'player') return false
    this.sql.exec(
      'update seats set character = ? where account_id = ?',
      JSON.stringify(character),
      accountId
    )
    return true
  }

  /** A player leaves, or the GM removes them: their character and its suggestions go with them. */
  unseat(accountId: string): void {
    this.sql.exec('delete from seats where account_id = ?', accountId)
    this.sql.exec('delete from suggestions where account_id = ?', accountId)
    this.sql.exec('delete from answers where account_id = ?', accountId)
    // The pause they called for stays up; who called for it goes with them.
    const stop = this.get('stop')
    if (stop?.by.some(p => p.accountId === accountId))
      this.set('stop', {
        at: stop.at,
        by: stop.by.filter(p => p.accountId !== accountId),
        shared: true
      })
  }

  /**
   * The room's whole storage, for the nightly backup (`./backup.ts`), but for
   * the stop sign: who pressed it is kept only while it is up. What is left of
   * older presses goes with it.
   */
  dump(now: number): RoomDump {
    if (this.get('stopKithIds')) this.set('stopKithIds', this.kithPresses(now))
    const all = dumpRoom(this.sql)
    const { meta = [] } = all.tables
    const kept = meta.filter(row => row.key !== 'stop' && row.key !== 'stopKithIds')
    return { ...all, tables: { ...all.tables, meta: kept } }
  }

  /** The GM closed the table: nothing is kept. */
  wipe(): void {
    this.sql.exec('delete from meta')
    this.sql.exec('delete from seats')
    this.sql.exec('delete from suggestions')
    this.sql.exec('delete from rolls')
    this.sql.exec('delete from answers')
  }

  roleOf(accountId: string): Role | null {
    if (this.get('gm')?.accountId === accountId) return 'gm'
    const seated = this.sql.exec('select 1 from seats where account_id = ?', accountId)
    return seated.length ? 'player' : null
  }

  /**
   * One message from `accountId`'s socket. `now` and `newId` stamp a GM's
   * suggestion.
   */
  apply(
    accountId: string,
    m: ClientMessage,
    now: number = Date.now(),
    newId: () => string = () => crypto.randomUUID()
  ): Applied {
    const role = this.roleOf(accountId)
    if (role === null) return 'refused'
    if (m.type === 'suggest') {
      // The GM suggests a change to a seated player's character; only its owner applies it.
      if (role !== 'gm' || this.roleOf(m.to) !== 'player') return 'refused'
      const waiting = this.sql.exec<{ n: number }>(
        'select count(*) as n from suggestions where account_id = ?',
        m.to
      )[0]
      if ((waiting?.n ?? 0) >= MAX_SUGGESTIONS) return 'refused'
      const { type: _, to, ...body } = m
      this.sql.exec(
        'insert into suggestions (id, account_id, body, at) values (?, ?, ?, ?)',
        newId(),
        to,
        JSON.stringify(body),
        now
      )
      return 'changed'
    }
    if (m.type === 'resolve') {
      // The owner took it or turned it down, or the GM withdrew it.
      const row = this.sql.exec<{ account_id: string }>(
        'select account_id from suggestions where id = ?',
        m.id
      )[0]
      if (!row || (role !== 'gm' && row.account_id !== accountId)) return 'refused'
      this.sql.exec('delete from suggestions where id = ?', m.id)
      if (role !== 'gm' && m.applied !== undefined) {
        this.sql.exec(
          'insert or replace into answers (id, account_id, applied, at) values (?, ?, ?, ?)',
          m.id,
          accountId,
          m.applied ? 1 : 0,
          now
        )
        this.sql.exec(
          'delete from answers where id not in (select id from answers order by at desc, id limit ?)',
          MAX_SUGGESTIONS
        )
      }
      return 'changed'
    }
    if (m.type === 'roll') {
      if (role !== 'player') return 'refused'
      this.sql.exec(
        'insert or ignore into rolls (id, body, at) values (?, ?, ?)',
        m.id,
        JSON.stringify(m.roll),
        now
      )
      this.sql.exec(
        'delete from rolls where id not in (select id from rolls order by at desc, id limit ?)',
        MAX_ROLLS
      )
      return 'changed'
    }
    if (m.type === 'character') {
      if (role !== 'player') return 'refused'
      // An older copy of the same character, from a device left open: the newer one stays.
      if (m.character !== null && this.holdsNewer(accountId, m.character)) return 'ignored'
      this.sql.exec(
        'update seats set character = ? where account_id = ?',
        m.character === null ? null : JSON.stringify(m.character),
        accountId
      )
      return 'changed'
    }
    if (role !== 'gm') return 'refused'
    if (m.type === 'took') {
      const row = this.sql.exec<{ body: string }>('select body from rolls where id = ?', m.id)[0]
      const said = row ? (JSON.parse(row.body) as RollSaid) : null
      // Taken already, from the GM's other device.
      if (!said?.fear) return 'ignored'
      this.addFear(said.fear)
      const took = JSON.stringify({ ...said, fear: 0 })
      this.sql.exec('update rolls set body = ? where id = ?', took, m.id)
      return 'changed'
    }
    if (m.type === 'session') {
      if (this.sessionJustStarted(now)) return 'ignored'
      this.sql.exec('delete from rolls')
      this.sql.exec('delete from answers')
      this.set('session', (this.get('session') ?? 0) + 1)
      this.set('sessionAt', now)
      return 'changed'
    }
    if (m.type === 'name') this.set('name', m.name)
    else if (m.type === 'fear') this.set('fear', m.fear)
    else if (m.type === 'rules') this.set('rules', m.rules)
    else this.set('countdowns', m.countdowns)
    return 'changed'
  }

  /**
   * Fear the Discord bot gave the GM's campaign (or took), on top of the table's
   * own: the GM may have spent some the account has not heard of yet. False when
   * no table is open.
   */
  addFear(change: number): boolean {
    if (!this.isOpen()) return false
    this.set('fear', Math.max(0, Math.min(MAX_FEAR, (this.get('fear') ?? 0) + change)))
    return true
  }

  private sessionJustStarted(now: number): boolean {
    const at = this.get('sessionAt')
    return at !== undefined && now - at < SESSION_AGAIN_MS
  }

  /** Whether the seat's character is the same one as `character`, saved later. */
  private holdsNewer(accountId: string, character: unknown): boolean {
    const row = this.sql.exec<{ character: string | null }>(
      'select character from seats where account_id = ?',
      accountId
    )[0]
    if (!row?.character) return false
    const held = JSON.parse(row.character) as { id?: unknown; updatedAt?: unknown }
    const sent = character as { id?: unknown; updatedAt?: unknown }
    return (
      held.id === sent.id &&
      typeof held.updatedAt === 'number' &&
      typeof sent.updatedAt === 'number' &&
      held.updatedAt > sent.updatedAt
    )
  }

  /**
   * Anyone at the table presses the stop sign: up for everyone until whoever
   * pressed it, or the GM, takes it down. Pressed by a second person while up,
   * it is theirs too, and the GM's to take down.
   */
  stop(player: Person, now: number): StopRaised {
    if (!this.isOpen()) return { at: null, post: 'go' }
    // Their seat is `../stop.ts`'s to check: a room that missed them joining still stops.
    const up = this.get('stop')
    // Each pause has a time of its own, later than the last one's.
    const at = up?.at ?? Math.max(now, (this.get('stopOver') ?? 0) + 1)
    const others = (up?.by ?? []).filter(p => p.accountId !== player.accountId)
    const shared = up?.shared === true || others.length > 0
    this.set('stop', { at, by: [...others, player], shared })
    const heard = this.get('stopHeard')
    if (heard?.pause === at) return { at, post: heard.how }
    const last = this.get('stopPost')
    const turn = !last || now - last.at >= STOP_POST_EVERY_MS
    if (turn) this.set('stopPost', { at: now, up: false, pause: at })
    const before = last?.pause === at ? (last.up ? 'sent' : 'unsure') : 'wait'
    return { at, post: turn ? 'go' : before }
  }

  /**
   * Where a press went; a turn the bot surely didn't use is free again. Says
   * whether Kith.town's answer was for this pause, or one before it: then it
   * told nobody of this one.
   */
  stopTold({ pause, kith, byBot, byKith }: StopTold, now: number): StopAnswered {
    // Closed while it was being told: nothing is kept of it.
    if (!this.isOpen()) return 'this'
    let answered: StopAnswered = 'this'
    if (kith) {
      const known = this.kithPresses(now)
      const same = known.find(x => x.id !== null && x.id === kith.id)
      // Kith.town never answered about that one, so this answer may be its.
      const cutOff = known.find(x => x.id === null && x.pause !== pause)
      const of = kith.id === null ? pause : ((same ?? cutOff)?.pause ?? pause)
      const guess = same ? same.guess === true : cutOff !== undefined
      if (of !== pause) answered = guess ? 'unsure' : 'earlier'
      if (!same) this.set('stopKithIds', [...known, { id: kith.id, at: now, pause: of, guess }])
    }
    // An answer can come in late, after another pause went up: that one's own word stands.
    const last = this.get('stopPost')
    if (last?.pause === pause) {
      if (byBot === 'no') this.set('stopPost', null)
      else if (byBot === 'sent') this.set('stopPost', { ...last, up: true })
    }
    const how = byBot === 'sent' ? byBot : byKith
    const heard = this.get('stopHeard')
    const newer = !heard || heard.pause < pause || (heard.pause === pause && heard.how !== 'sent')
    if (how && newer) this.set('stopHeard', { pause, how })
    return answered
  }

  /** Kith.town's presses it would still answer a new one with. */
  private kithPresses(now: number): Meta['stopKithIds'] {
    return (this.get('stopKithIds') ?? []).filter(x => now - x.at < KITH_SAME_PRESS_MS)
  }

  /**
   * The stop sign taken down, by the one person who pressed it or the GM; false
   * for anyone else. Only the pause they saw (`at`): a newer one stays up.
   */
  liftStop(accountId: string, at: number, now: number): boolean {
    const role = this.roleOf(accountId)
    const stop = this.get('stop')
    if (role === null) return false
    if (!stop || stop.at !== at) return true
    if (role !== 'gm' && !onlyBy(stop, accountId)) return false
    this.set('stop', null)
    this.set('stopOver', stop.at)
    this.set('stopKithIds', this.kithPresses(now))
    return true
  }

  /** The stop sign as `you` see it: who pressed it is the GM's alone to know. */
  private stopFor(you: string, role: Role): StopNow | null {
    const stop = this.get('stop')
    if (!stop) return null
    const others = stop.by.filter(p => p.accountId !== you).map(p => p.name)
    return {
      at: stop.at,
      mine: others.length < stop.by.length,
      mayLift: role === 'gm' || onlyBy(stop, you),
      ...(role === 'gm' && others.length > 0 ? { by: others.join(' and ') } : {})
    }
  }

  /**
   * What a GM's message marks for the campaign's Discord channel
   * (`./moments.ts`), taken before it is applied: a session started, a
   * countdown triggered. Plain words, one line each; nothing for anything else
   * (Fear, names, rules and characters change too often to post).
   *
   * A session is not numbered: the campaign's own log numbers them, not the
   * room. A trigger posts once: the room remembers the highest it posted per
   * countdown, so a stale browser putting an older count back, then the newer
   * one again, posts nothing new.
   */
  takeMoments(accountId: string, m: ClientMessage, now: number = Date.now()): string[] {
    if (this.roleOf(accountId) !== 'gm') return []
    if (m.type === 'session') return this.sessionJustStarted(now) ? [] : ['A session started']
    if (m.type !== 'countdowns') return []
    const posted = { ...(this.get('posted') ?? {}) }
    for (const c of this.get('countdowns') ?? [])
      posted[c.id] = Math.max(posted[c.id] ?? 0, c.triggered)
    const fired = m.countdowns.filter(c => c.id in posted && c.triggered > (posted[c.id] ?? 0))
    for (const c of m.countdowns) posted[c.id] = Math.max(posted[c.id] ?? 0, c.triggered)
    this.set('posted', posted)
    return fired.map(c => `Countdown triggered: ${c.name}`)
  }

  private answers(): Answer[] {
    return this.sql
      .exec<{ id: string; account_id: string; applied: number; at: number }>(
        'select id, account_id, applied, at from answers order by at desc, id'
      )
      .map(r => ({ id: r.id, to: r.account_id, applied: r.applied === 1, at: r.at }))
  }

  /** The table as `you` sees it, with `online` the accounts that have a socket open. */
  snapshot(you: string, online: ReadonlySet<string>): TableSnapshot | null {
    const gm = this.get('gm')
    const role = this.roleOf(you)
    if (gm === undefined || role === null) return null
    const seats = this.sql
      .exec<{ account_id: string; name: string; character: string | null }>(
        'select account_id, name, character from seats order by joined_at, account_id'
      )
      .map(
        (s): Seat => ({
          accountId: s.account_id,
          name: s.name,
          character: s.character === null ? null : JSON.parse(s.character),
          online: online.has(s.account_id)
        })
      )
    // The GM sees every suggestion; a player sees only those for their own character.
    const suggestions = this.sql
      .exec<{ id: string; account_id: string; body: string; at: number }>(
        role === 'gm'
          ? 'select id, account_id, body, at from suggestions order by at, id'
          : 'select id, account_id, body, at from suggestions where account_id = ? order by at, id',
        ...(role === 'gm' ? [] : [you])
      )
      .map(
        (r): Suggestion => ({
          ...(JSON.parse(r.body) as Omit<Suggestion, 'id' | 'to' | 'at'>),
          id: r.id,
          to: r.account_id,
          at: r.at
        })
      )
    const rolls = this.sql
      .exec<{ id: string; body: string; at: number }>(
        'select id, body, at from rolls order by at desc, id'
      )
      .map((r): TableRoll => ({ ...(JSON.parse(r.body) as RollSaid), id: r.id, at: r.at }))
    return {
      type: 'table',
      id: this.get('id') ?? '',
      name: this.get('name') ?? '',
      fear: this.get('fear') ?? 0,
      countdowns: this.get('countdowns') ?? [],
      rules: this.get('rules') ?? emptyRules(),
      gm: { ...gm, online: online.has(gm.accountId) },
      seats,
      suggestions,
      rolls,
      ...(role === 'gm' ? { answers: this.answers() } : {}),
      session: this.get('session') ?? 0,
      stop: this.stopFor(you, role),
      stopOver: this.get('stopOver') ?? 0,
      you: { accountId: you, role }
    }
  }
}
