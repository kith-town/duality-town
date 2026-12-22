/**
 * What the room (`TableLogic`, `./room.ts`) and the Worker (`../stop.ts`)
 * tell each other about a stop sign.
 */

/** A press the room took: when its pause went up, and the press's id. `null` where the table isn't open. */
export type StopRaised = { at: number; id: string } | null

/**
 * Whether the site's own bot may post a pause: `go`, or not again (yet), for a
 * post of this pause (`sent`), one that may have gone up (`unsure`), or one of a
 * pause just before it (`wait`).
 */
export type StopTurn = 'go' | 'sent' | 'unsure' | 'wait'

/** The sign as Kith.town has it, its people by their accounts here (none, for somebody without one). */
export type StopHeard = {
  rev: number
  up: { id: string; name: string; accounts: string[]; gms: string[] }[]
}
