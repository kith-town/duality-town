import type { CounterContext } from './abilities'
import type { Character, Derived } from './character'
import type { Party } from './party'
import type { RollAsk } from './rollAsk'
import type { PlayFn } from './Sheet'

/** What every part of the sheet takes from it: the character and how to change it. */
export type Desk = {
  c: Character
  d: Derived
  readOnly: boolean
  /**
   * The player's own sheet, in their hands: death moves, notes and the way into the Builder are
   * theirs. Neither readOnly nor own, a GM is editing it.
   */
  own: boolean
  /** Whoever holds it may roll its dice and rest: its player, or the GM while that player is out. */
  rolls: boolean
  party: Party | null
  /** A mark at the table: one step Undo takes back. */
  play: PlayFn
  /** A change that is not a mark: no undo step. */
  quiet: PlayFn
  /** Hands a roll to the dice tray. */
  roll: (ask: RollAsk) => void
  /** What a feature or a card keeps count of. */
  deal: {
    x: CounterContext
    counters: Record<string, number>
    setCounter: (key: string, n: number) => void
    uses: { used: string[]; toggle: (key: string) => void }
    /** Features the sheet's numbers already hold, and where. */
    counted: Map<string, string>
  }
}
