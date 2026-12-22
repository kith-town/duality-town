import type { CounterContext } from './abilities'
import type { Character, Derived } from './character'
import type { Party } from './party'
import type { RollAsk } from './rollAsk'
import type { PlayFn } from './Sheet'

/** What the Sheet page's three columns take from the sheet: the character and how to change it. */
export type Desk = {
  c: Character
  d: Derived
  readOnly: boolean
  party: Party | null
  /** A mark at the table: one step Undo takes back. */
  play: PlayFn
  /** A change that is not a mark: no undo step. */
  quiet: PlayFn
  /** Hands a roll to the dice tray. */
  roll: (ask: RollAsk) => void
  /** What every ability card needs. */
  deal: {
    x: CounterContext
    counters: Record<string, number>
    setCounter: (key: string, n: number) => void
    uses: { used: string[]; toggle: (key: string) => void }
    folded: (key: string) => boolean
    fold: (key: string) => void
    /** For the features that start short: whether one is, and opening it. */
    short: (key: string) => boolean
    open: (key: string) => void
    /** Features the sheet's numbers already hold, and where. */
    counted: Map<string, string>
  }
  /** Weapons, armor and vault cards start short: whether one is, and opening it. */
  short: (key: string) => boolean
  open: (key: string) => void
}
