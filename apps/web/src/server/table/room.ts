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

import type { StopHeard } from 'kithtown/kith/worker'
import {
  forgetStopPresser,
  hearKithStop,
  liftStop,
  NO_STOP,
  pressStop,
  type StopState,
  type StopViewer,
  stopSeen,
  stopTaken
} from 'kithtown/kith/worker'
import { dumpRoom, type RoomDump, type RoomSql } from 'kithtown/kith/worker/rooms'
import type { Countdown } from '../../campaigns/encounter'
import { MAX_FEAR } from '../../campaigns/encounter'
import { emptyRules } from '../../campaigns/rulesets'
import { type LevelUp, levelIn, levelOwed, raised } from '../../table/levelUp'
import type {
  ClientMessage,
  Role,
  RollPage,
  RollSaid,
  Seat,
  TableSnapshot
} from '../../table/protocol'
import type { GmEdited } from '../gmSheets'
import { type Played, playedOf } from '../kithCharacter'
import type { Kept, Person } from './api'
import type { StopRaised, StopTurn } from './pause'
import { keepRoll, rollPage } from './rolls'
import { type Meta, MIGRATIONS, OUT_MS } from './schema'

/** The Durable Object's SQLite (the kit's `storageSql`), or `bun:sqlite` in a test. */
export type { RoomSql }

/** The least time between two stop sign posts by the site's own bot to one table's channel. */
const STOP_POST_EVERY_MS = 60_000

/** What says who pressed a stop sign: never in a backup. */
const STOP_KEY: keyof Meta = 'stopSign'

/** What `apply` did with a message: changed the table, had nothing to change, or refused it. */
export type Applied = 'changed' | 'ignored' | 'refused'

/**
 * A character stamped no later than now: the account stamps its copy by this clock, so one from a
 * device whose clock runs ahead must not stay the newer of the two.
 */
function byThisClock<T>(character: T, now: number): T {
  const { updatedAt } = character as { updatedAt?: unknown }
  return typeof updatedAt === 'number' && updatedAt > now
    ? { ...character, updatedAt: now }
    : character
}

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

  /**
   * The campaign as Kith.town keeps it: its name, its GM and everybody who sits here, whole.
   * A lower number than the last is an older copy, and changes nothing. Null then, or who
   * `arrived` and who `left`, and whether that was the first copy.
   */
  keep(
    { number, name, gm, players }: Kept,
    now: number
  ): { first: boolean; arrived: Person[]; left: string[] } | null {
    const last = this.get('kept')
    const was = this.get('gm')
    if (was === undefined || (last !== undefined && last > number)) return null
    this.set('kept', number)
    this.set('name', name)
    this.set('gm', gm)
    const seated = this.sql
      .exec<{ account_id: string }>('select account_id from seats')
      .map(s => s.account_id)
    const left = seated.filter(id => !players.some(p => p.accountId === id))
    for (const id of left) this.unseat(id)
    const arrived = players.filter(p => !seated.includes(p.accountId))
    players.forEach((p, i) => {
      this.seat(p, now + i)
    })
    // Whoever ran it until now, or runs it from now, sees another page of it.
    if (was.accountId !== gm.accountId) left.push(was.accountId, gm.accountId)
    return { first: last === undefined, arrived, left: [...new Set(left)] }
  }

  /**
   * Opened as the shared database has it. One open already is left as it is, unless it missed that
   * somebody else runs the campaign now. Whether anything changed, and who sees another page of it.
   */
  ensure(init: Parameters<TableLogic['open']>[0], players: Person[], now: number): string[] | null {
    if (!this.isOpen()) {
      this.open(init)
      for (const p of players) this.seat(p, now)
      return []
    }
    if (this.get('gm')?.accountId === init.gm.accountId) return null
    const last = this.get('kept')
    const done = this.keep({ number: last ?? 0, name: init.name, gm: init.gm, players }, now)
    if (last === undefined) this.letGo()
    return done?.left ?? null
  }

  /** Kith.town keeps it no more: its GM's again, as it stands. */
  letGo(): void {
    this.sql.exec("delete from meta where key = 'kept'")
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
    return this.playedBy(accountId)?.id ?? null
  }

  /** The character a seated player plays, as Kith.town is told of it (`../kithCharacter.ts`). */
  playedBy(accountId: string): Played | null {
    const character = this.characterAt(accountId)
    return character === null ? null : playedOf(character)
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
    this.settleLevelUp()
    return true
  }

  /**
   * A player deleted a character: it comes off their seat. They keep the seat. False if they brought another one, or none.
   */
  dropCharacter(accountId: string, characterId: string): boolean {
    if (this.characterOf(accountId) !== characterId) return false
    this.sql.exec('update seats set character = null where account_id = ?', accountId)
    this.settleLevelUp(characterId)
    return true
  }

  /**
   * The GM edited a player's sheet, which their account has saved (`../gmSheets.ts`). False for a
   * character they no longer play here, or one the room has a newer copy of.
   */
  gmEdited(accountId: string, character: GmEdited): boolean {
    if (this.characterOf(accountId) !== character.id || this.holdsNewer(accountId, character))
      return false
    // As the player's own page sends it (`table/seat.ts`).
    return this.assign(accountId, { ...character, play: { ...character.play, notes: '' } })
  }

  /** A player leaves, or the GM removes them: their character goes with them. */
  unseat(accountId: string): void {
    if (this.get('out')?.[accountId] !== undefined) this.markOut(accountId, false, 0)
    const character = this.characterOf(accountId)
    this.sql.exec('delete from seats where account_id = ?', accountId)
    if (character) this.settleLevelUp(character)
    this.sql.exec('delete from suggestions where account_id = ?', accountId)
    this.sql.exec('delete from answers where account_id = ?', accountId)
    // The pause they called for stays up; who called for it goes with them.
    this.setStop(forgetStopPresser(this.stopState(), accountId))
  }

  /**
   * The room's whole storage, for the nightly backup (`./backup.ts`), but for
   * the stop sign: who pressed it is kept only while it is up.
   */
  dump(): RoomDump {
    const all = dumpRoom(this.sql)
    const { meta = [] } = all.tables
    const kept = meta.filter(row => row.key !== STOP_KEY)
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
   * One message from `accountId`'s socket.
   */
  apply(accountId: string, m: ClientMessage, now: number = Date.now()): Applied {
    const role = this.roleOf(accountId)
    if (role === null) return 'refused'
    if (m.type === 'roll') {
      if (role !== 'player') return 'refused'
      const mine = { id: m.id, roll: m.roll, by: accountId, seat: accountId }
      return keepRoll(this.sql, mine, now) ? 'changed' : 'ignored'
    }
    if (m.type === 'character') {
      if (role !== 'player') return 'refused'
      // An older copy of the same character, from a device left open: the newer one stays.
      if (m.character !== null && this.holdsNewer(accountId, m.character)) return 'ignored'
      this.sql.exec(
        'update seats set character = ? where account_id = ?',
        m.character === null ? null : JSON.stringify(byThisClock(m.character, now)),
        accountId
      )
      this.settleLevelUp()
      return 'changed'
    }
    if (role !== 'gm') return 'refused'
    if (m.type === 'level-up') {
      const next = m.off ? null : this.nextLevelUp()
      if (m.off ? !this.get('levelUp') : next === null) return 'ignored'
      this.set('levelUp', next)
      return 'changed'
    }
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
      // The rolls stay. Fear nobody added from the last session's is not offered in this one.
      this.sql.exec(
        "update rolls set body = json_set(body, '$.fear', 0) where json_extract(body, '$.fear') > 0"
      )
      this.set('session', (this.get('session') ?? 0) + 1)
      this.set('sessionAt', now)
      return 'changed'
    }
    if (m.type === 'name') {
      // Renamed on Kith.town first, whose copy says so (`keep`).
      if (this.get('kept') !== undefined) return 'ignored'
      this.set('name', m.name)
    } else if (m.type === 'fear') this.set('fear', m.fear)
    else if (m.type === 'rules') this.set('rules', m.rules)
    else this.set('countdowns', m.countdowns)
    return 'changed'
  }

  /** The rolls made before the one with the id `before`, or the newest: a page of them, newest first. */
  rollPage(before?: string): RollPage {
    return rollPage(this.sql, this.get('gm'), before)
  }

  /** The GM's roll for a player who is out, which the Worker has checked (`../absence.ts`). */
  gmRolled(gm: string, seat: string, m: { id: string; roll: RollSaid }, now: number): Applied {
    if (this.roleOf(gm) !== 'gm' || this.roleOf(seat) !== 'player') return 'refused'
    return keepRoll(this.sql, { ...m, by: gm, seat }, now) ? 'changed' : 'ignored'
  }

  /** The GM says a player is out today, or back: for a campaign that isn't on Kith.town. */
  markOut(accountId: string, out: boolean, now: number): void {
    const { [accountId]: _, ...others } = this.get('out') ?? {}
    if (this.roleOf(accountId) === 'player')
      this.set('out', out ? { ...others, [accountId]: now } : others)
  }

  outToday(accountId: string, now: number): boolean {
    const at = this.get('out')?.[accountId]
    return at !== undefined && now - at < OUT_MS
  }

  /** An account deleted here takes its rolls with it, and those made for it. False when it had none. */
  forgetRolls(accountId: string): boolean {
    return (
      this.sql.exec('delete from rolls where account_id = ?1 or seat = ?1 returning id', accountId)
        .length > 0
    )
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

  private characters(): unknown[] {
    return this.sql
      .exec<{ character: string }>('select character from seats where character is not null')
      .map(s => JSON.parse(s.character))
  }

  /** Whether somebody here has yet to take the level the GM gave them. */
  private levelingUp(): boolean {
    const up = this.get('levelUp') ?? undefined
    return this.characters().some(c => levelOwed(up, c) !== null)
  }

  /** What "Level up the party" would give now: nothing while somebody hasn't taken the last. */
  private nextLevelUp(): LevelUp | null {
    const next = this.levelingUp() ? null : raised(this.characters())
    return next && { ...this.get('levelUp'), ...next }
  }

  /**
   * The last of them to level up ends it, so a level taken back later owes nothing. A character
   * its player swapped out keeps the level it was given; one that has `gone` for good does not.
   */
  private settleLevelUp(gone?: string): void {
    const up = { ...this.get('levelUp') }
    if (Object.keys(up).length === 0) return
    if (gone) delete up[gone]
    if (!this.levelingUp()) for (const c of this.characters()) delete up[levelIn(c)?.id ?? '']
    this.set('levelUp', Object.keys(up).length > 0 ? up : null)
  }

  private sessionJustStarted(now: number): boolean {
    const at = this.get('sessionAt')
    return at !== undefined && now - at < SESSION_AGAIN_MS
  }

  /** The seat's character as it is kept. */
  private characterAt(accountId: string): string | null {
    return (
      this.sql.exec<{ character: string | null }>(
        'select character from seats where account_id = ?',
        accountId
      )[0]?.character ?? null
    )
  }

  /** Whether the seat's character is the same one as `character`, saved later. */
  private holdsNewer(accountId: string, character: unknown): boolean {
    const seated = this.characterAt(accountId)
    if (seated === null) return false
    const held = JSON.parse(seated) as { id?: unknown; updatedAt?: unknown }
    const sent = character as { id?: unknown; updatedAt?: unknown }
    return (
      held.id === sent.id &&
      typeof held.updatedAt === 'number' &&
      typeof sent.updatedAt === 'number' &&
      held.updatedAt > sent.updatedAt
    )
  }

  /** The stop sign as it stands. */
  private stopState(): StopState {
    return this.get('stopSign') ?? NO_STOP
  }

  private setStop(state: StopState): void {
    this.set('stopSign', state)
  }

  private stopViewer(accountId: string): StopViewer {
    return { account: accountId, runs: this.roleOf(accountId) === 'gm' }
  }

  /** Anyone at the table (`../stop.ts` checks) presses it, as the press `id`: up on every screen at once. */
  stop(player: Person, id: string, now: number): StopRaised {
    if (!this.isOpen()) return null
    const press = {
      id,
      account: player.accountId,
      name: player.name,
      gm: this.get('gm')?.accountId ?? null
    }
    const pressed = pressStop(this.stopState(), press, now)
    this.setStop(pressed.state)
    return { at: pressed.state.at ?? now, id: pressed.id }
  }

  /** Kith.town took the press `id`, as `kithId`. */
  stopTaken(id: string, kithId: string): void {
    if (this.isOpen()) this.setStop(stopTaken(this.stopState(), id, kithId))
  }

  /** Whether the site's own bot may post of the pause `at` now, again if Discord never confirmed it; a turn given is held till {@link stopPosted}. */
  stopTurn(at: number, now: number): StopTurn {
    const last = this.get('stopPost')
    const kith = this.get('stopKith')
    const mine = last?.pause === at
    if ((mine && last.up) || (kith?.pause === at && kith.up)) return 'sent'
    if (kith?.pause === at) return 'unsure'
    if (last && now - last.at < STOP_POST_EVERY_MS) return mine ? 'unsure' : 'wait'
    if (this.isOpen()) this.set('stopPost', { at: now, up: false, pause: at })
    return 'go'
  }

  /** What came of the bot's post: surely not up, its turn is free again. */
  stopPosted(at: number, how: 'sent' | 'unsure' | 'no'): void {
    const last = this.get('stopPost')
    // An answer can come in late, after another pause went up: that one's own word stands.
    if (last?.pause === at && how !== 'unsure')
      this.set('stopPost', how === 'no' ? null : { ...last, up: true })
  }

  /** Kith.town posted of the pause `at`, or may have: the bot has nothing to add. */
  stopTold(at: number, how: 'sent' | 'unsure'): void {
    if (how === 'unsure' && this.get('stopKith')?.pause === at) return
    if (this.stopState().at === at) this.set('stopKith', { up: how === 'sent', pause: at })
  }

  /**
   * The stop sign taken down, by the one person who pressed it or the GM: the
   * presses it was, or null for anyone else. Only the pause they saw (`at`): a newer one stays up.
   */
  liftStop(accountId: string, at: number): readonly string[] | null {
    if (this.roleOf(accountId) === null) return null
    const lifted = liftStop(this.stopState(), this.stopViewer(accountId), at)
    if (lifted && lifted.ids.length > 0) this.setStop(lifted.state)
    return lifted?.ids ?? null
  }

  /** What Kith.town says of the sign (`../stop.ts`): the presses it still has up that came down here. */
  hearStop(told: StopHeard, now: number): string[] {
    if (!this.isOpen()) return []
    // Somebody with more than one account here is whichever is at the table.
    const here = (accounts: readonly string[]) =>
      accounts.find(id => this.roleOf(id) !== null) ?? accounts[0] ?? null
    const up = told.up.map(({ id, name, accounts, gms }) => ({
      id,
      name,
      account: here(accounts),
      gm: here(gms)
    }))
    const { state, lifted } = hearKithStop(this.stopState(), { rev: told.rev, up }, now)
    this.setStop(state)
    return lifted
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

  /** The table as `you` sees it. */
  snapshot(you: string): TableSnapshot | null {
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
          character: s.character === null ? null : JSON.parse(s.character)
        })
      )
    const levelUp = this.get('levelUp')
    const { rolls, more } = this.rollPage()
    return {
      type: 'table',
      id: this.get('id') ?? '',
      name: this.get('name') ?? '',
      ...(this.get('kept') === undefined ? {} : { linked: true }),
      fear: this.get('fear') ?? 0,
      countdowns: this.get('countdowns') ?? [],
      rules: this.get('rules') ?? emptyRules(),
      gm,
      seats,
      suggestions: [],
      rolls,
      ...(more ? { moreRolls: true } : {}),
      session: this.get('session') ?? 0,
      ...(levelUp ? { levelUp } : {}),
      stop: stopSeen(this.stopState(), { account: you, runs: role === 'gm' }),
      stopOver: this.stopState().over,
      you: { accountId: you, role }
    }
  }
}
