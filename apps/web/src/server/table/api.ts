/** What a table's room is told and answers, for the Worker's side of it. */

import type { StopHeard } from 'kithtown/kith/worker'
import type { RollPage, RollSaid } from '../../table/protocol'
import type { GmEdited } from '../gmSheets'
import type { Played } from '../kithCharacter'
import type { StopRaised, StopTurn } from './pause'
import type { Applied, TableLogic } from './room'

export type Person = { accountId: string; name: string }

/** The campaign as the newest copy has it here (`../kithTables.ts`): the room is told it whole. */
export type Kept = { number: number; name: string; gm: Person; players: readonly Person[] }

/** What a table room offers the Worker over RPC (`./durable.ts`). */
export type TableRoomApi = {
  open(init: Parameters<TableLogic['open']>[0]): void
  seat(player: Person): void
  unseat(accountId: string): void
  assign(accountId: string, character: unknown): void
  dropCharacter(accountId: string, characterId: string): void
  gmEdited(accountId: string, character: GmEdited): void
  rollPage(before?: string): RollPage
  gmRolled(gm: string, seat: string, m: { id: string; roll: RollSaid }): Applied
  markOut(accountId: string, out: boolean): void
  outToday(accountId: string): boolean
  forgetRolls(accountId: string): void
  addFear(change: number): void
  characterOf(accountId: string): string | null
  played(accountIds: string[]): (Played | null)[] | null
  ensure(init: Parameters<TableLogic['open']>[0], players: Person[]): void
  stop(player: Person): StopRaised
  stopTaken(id: string, kithId: string): void
  stopTurn(at: number): StopTurn
  stopPosted(at: number, how: 'sent' | 'unsure' | 'no'): void
  stopTold(at: number, how: 'sent' | 'unsure'): void
  liftStop(accountId: string, at: number): readonly string[] | null
  hearStop(told: StopHeard): string[]
  close(): Promise<void>
  sendAway(): void
  rename(name: string): void
  keep(campaign: Kept): void
  letGo(): void
}
