/**
 * A new session, started by the player or by the GM for the whole campaign.
 *
 * Once-per-session uses come back (SRD 2.0 p.52's limits, `rests.ts`), and
 * each Luckbringer in the party, the character's own included, gives a Hope
 * (Halfling, SRD p.36). The GM's button raises the campaign's session count
 * (`TableSnapshot.session`); each player's sheet that sees it rise starts the
 * session on its own character, once, and remembers the count in
 * `play.sessions`. A character seeing a table for the first time only
 * remembers the count, so joining never starts a session.
 */
import { roll } from '@randsum/roller'
import { contextOf, countersAfter } from './abilities'
import type { Character, Derived, Play } from './character'
import { endSession, rollPrayer } from './classPools'
import { newMoon, ownedNames } from './featurePicks'
import { type Ally, giftsFrom, heldFeatures, vaultedCards } from './party'
import { refreshed } from './rests'

/** Where a session the player started on the sheet itself is counted, beside the tables'. */
export const OWN_SESSIONS = 'own'

/** Who gives this character a Hope at the start of a session: names, one per Luckbringer. */
export function luckbringers(c: Character, d: Derived, allies: Ally[]): string[] {
  return [
    ...(heldFeatures(d).some(f => f.name === 'Luckbringer') ? [c.name || 'You'] : []),
    ...giftsFrom(allies)
      .filter(g => g.rule.name === 'Luckbringer')
      .map(g => g.ally.c.name || g.ally.player)
  ]
}

/** What starting a session changes on the sheet, the last one's unspent dice cleared first. */
export function newSession(
  c: Character,
  d: Derived,
  allies: Ally[],
  d4 = () => roll('1d4').total,
  d6 = () => roll('1d6').total
): Partial<Play> {
  const slayer = endSession(c, d)
  const prayer = rollPrayer(d, d4)
  const luck = luckbringers(c, d, allies)
  const tokens = countersAfter(
    'session',
    heldFeatures(d),
    vaultedCards(d),
    slayer.patch.counters ?? c.play.counters ?? {},
    contextOf(d)
  )
  return {
    used: refreshed(c.play.used ?? [], 'session'),
    hope: Math.min(d.hopeMax, c.play.hope + luck.length + slayer.hope),
    ...(tokens.lines.length || slayer.hope ? { counters: tokens.counters } : {}),
    // None to roll yet is not all spent: a trait raised later still rolls them.
    ...newMoon(c.play, ownedNames(d), d6),
    ...(prayer ? { prayer: prayer.length ? prayer : undefined } : {})
  }
}

/**
 * The character after it catches up with table `table`'s session count `n`,
 * or null when nothing changes.
 */
export function catchSession(
  c: Character,
  d: Derived,
  table: string,
  n: number,
  allies: Ally[]
): Character | null {
  const seen = c.play.sessions?.[table]
  if (seen !== undefined && seen >= n) return null
  const sessions = { ...(c.play.sessions ?? {}), [table]: n }
  if (seen === undefined) return { ...c, play: { ...c.play, sessions } }
  return { ...c, play: { ...c.play, ...newSession(c, d, allies), sessions } }
}
