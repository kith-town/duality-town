/**
 * What a save was edited from: the `updatedAt` the account's copy had when this
 * device last read it. The Worker (`src/server/campaigns.ts`, `characters.ts`)
 * takes the save only while the account still has that copy, and otherwise
 * answers 412 with its own, for the device to merge (`merge3`) and send again.
 * A page from before this sends no header, and the newest `updatedAt` wins.
 */
export const SAVED_ON = 'x-duality-saved-on'

export function savedOn(request: Request): number | null {
  const n = Number(request.headers.get(SAVED_ON) ?? Number.NaN)
  return Number.isSafeInteger(n) ? n : null
}
