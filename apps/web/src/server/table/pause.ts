/**
 * What the room (`TableLogic.stop`, `./room.ts`) and the press (`../stop.ts`)
 * tell each other about a stop sign.
 */

/** What pressing the stop sign did in the room. */
export type StopRaised = {
  /** It is up on every open screen, since `at`; `null` where the room doesn't know who pressed it. */
  at: number | null
  /**
   * Whether the site's own bot may post it: `go`, or not again (yet), for a
   * post of this pause (`sent`), one that may have gone up (`unsure`), or one
   * of a pause before it (`wait`).
   */
  post: 'go' | 'sent' | 'unsure' | 'wait'
}

/** Which pause Kith.town's answer to a press was for: `unsure` after one that was cut off. */
export type StopAnswered = 'this' | 'earlier' | 'unsure'

/** Where a press went, told to the room afterwards (`TableLogic.stopTold`). */
export type StopTold = {
  /** The pause it was for (`StopRaised.at`). */
  pause: number
  /** The press as Kith.town has it, or `null` for one cut off, which it may have taken. */
  kith?: { id: string | null }
  /** Given a turn to post (`go`): whether the site's own bot did, as far as is known. */
  byBot?: 'sent' | 'unsure' | 'no'
  /** Kith.town told this table's Discord of the pause, or may have. */
  byKith?: 'sent' | 'unsure'
}
