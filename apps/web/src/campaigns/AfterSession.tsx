/**
 * After a session, over a campaign's Overview: the recap to write and the next date to pick, for its
 * GM, and a line with both for its players (the kit's `<st-after-session>`, the same on every site).
 * Kith.town says what is left to do (`table.after`), and it is done there.
 */
import { AfterSession as Card } from 'kithtown/kith/ui/react/after-session'
import type { Kith } from './KithTab'

export function AfterSession({ kith: { side } }: { kith: Kith }) {
  const after = side && 'table' in side ? side.table?.after : undefined
  return after ? <Card className="kith-block" session={after} /> : null
}
