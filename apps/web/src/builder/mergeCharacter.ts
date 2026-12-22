import { merge3 } from '../lib/merge3'
import { mergeText } from '../lib/mergeText'
import { type Character, clampPlay } from './character'
import { mergeOwn } from './homebrew'
import { mergeHands } from './mergeHands'
import { countersWith } from './selfCare'
import { OWN_SESSIONS } from './sessions'

/**
 * Two devices' edits of one character. What a choice starts over comes with it,
 * from the device that chose: a class (`setClass`), a transformation
 * (`setTransformation`). The marks are held to what the result can carry.
 */
export function mergeCharacter(base: Character, later: Character, earlier: Character): Character {
  let c = merge3(base, later, earlier)
  // A description written on each device keeps both, however short.
  const [was, one, two] = [base, later, earlier].map(x => x.description ?? '') as [
    string,
    string,
    string
  ]
  if (one !== two && one !== was && two !== was) c = { ...c, description: mergeText(was, one, two) }
  if (later.class !== earlier.class) {
    const from = later.class === base.class ? earlier : later
    const { subclass, cards, levels, classItem, background, connections, primary } = from
    c = {
      ...c,
      ...{
        class: from.class,
        subclass,
        cards,
        levels,
        classItem,
        background,
        connections,
        primary,
        stances: from.stances ?? []
      },
      play: { ...c.play, vault: from.play.vault, stance: from.play.stance ?? null }
    }
  }
  c = { ...c, ...mergeHands(base, later, earlier, c) }
  if (later.transformation !== earlier.transformation) {
    const from = later.transformation === base.transformation ? earlier : later
    const { transformation, transformationAnswers, skinDeep } = from
    const { feed, loadoutMax } = from.play
    const counters = countersWith(c.play.counters, from.play.counters)
    c = {
      ...c,
      ...{ transformation, transformationAnswers, skinDeep },
      play: { ...c.play, feed, loadoutMax, counters }
    }
  }
  // Prayer Dice belong to the session that rolled them: the device further on wins, and of two at
  // the same new session, the one with dice spent. Seeing a table for the first time starts none.
  const started = (x: Character) =>
    Object.entries({ [OWN_SESSIONS]: 0, ...base.play.sessions }).reduce(
      (sum, [t, n]) => sum + Math.max(0, (x.play.sessions?.[t] ?? n) - n),
      0
    )
  const ahead = started(later) - started(earlier)
  const [a, b] = [later.play.prayer, earlier.play.prayer]
  if (ahead !== 0) {
    const from = ahead > 0 ? later : earlier
    // The new session turned unspent Slayer Dice into Hope: they do not come back, and what
    // each device did to its Hope counts, so the Hope they gave is not lost.
    const slayer = Object.entries(from.play.counters ?? {}).filter(([k]) => k.endsWith(':Slayer'))
    const counters = { ...c.play.counters, ...Object.fromEntries(slayer) }
    const other = from === later ? earlier : later
    // Two that both started one already have its Hope.
    const hope = started(other)
      ? c.play.hope
      : Math.max(0, from.play.hope + other.play.hope - base.play.hope)
    c = { ...c, play: { ...c.play, hope, counters, prayer: from.play.prayer } }
  } else if (started(later) > 0 && a && b)
    c = { ...c, play: { ...c.play, prayer: b.length < a.length ? b : a } }
  else if (base.play.prayer && a && b) {
    // Dice spent on either device since are spent on both; a set rolled anew merges as one value.
    const spentA = without(base.play.prayer, a)
    const spentB = without(base.play.prayer, b)
    const left = spentA && spentB && without(base.play.prayer, spentA)
    if (left) {
      const prayer = spentB.reduce((dice, x) => without(dice, [x]) ?? dice, left)
      c = { ...c, play: { ...c.play, prayer } }
    }
  }
  return clampPlay(mergeOwn(base, later, earlier, c))
}

/** The dice with others taken out, or null when those were not all among them. */
function without(dice: number[], out: number[]): number[] | null {
  const left = [...dice]
  for (const x of out) {
    const at = left.indexOf(x)
    if (at < 0) return null
    left.splice(at, 1)
  }
  return left
}
