/** The weapons of a character edited on two devices: none a swap moved is lost or copied. */
import { type Character, UNARMED } from './character'
import { type Hands, handsFull } from './hands'

/**
 * `merged` has each slot as a plain merge leaves it. With no swap that stands, and the bags
 * merge. A swap moves weapons between hand and bag, so then the slots it changed are the
 * swapping device's (the later one's, of two), and the bag is what is owned and not in hand.
 * It can come to more than two: the player puts one down, rather than the site choosing.
 */
export function mergeHands(
  base: Character,
  later: Character,
  earlier: Character,
  merged: Character
): Partial<Hands> {
  const swapped = [later, earlier].find(x => swaps(base, x))
  if (!swapped) {
    const [b, l, e] = [base, later, earlier].map(x => x.carried ?? []) as [Bag, Bag, Bag]
    return b.length || l.length || e.length ? { carried: together(b, l, e) } : {}
  }
  const other = swapped === later ? earlier : later
  // Only a Brawler goes unarmed: with a new class from the other device, its weapon stands.
  const drew =
    swapped.primary !== base.primary && (swapped.primary !== UNARMED || merged.class === 'brawler')
  const primary = drew ? swapped.primary : merged.primary
  // A Builder pick on the other device: it moved nothing between hand and bag.
  const picked = !swaps(base, other)
  // A secondary that pick cleared, for a primary that takes both hands, was not put down.
  const cleared = picked && !!base.secondary && other.secondary === null && handsTaken(other)
  const chosen =
    (drew && cleared) || swapped.secondary !== base.secondary ? swapped.secondary : merged.secondary
  const secondary = handsTaken({ ...merged, primary }) ? null : chosen
  // A pick that lost its slot to the swap neither adds a weapon nor puts one down.
  const theirs = {
    ...other,
    ...(drew && picked ? { primary: base.primary } : {}),
    ...(cleared || (picked && swapped.secondary !== base.secondary)
      ? { secondary: base.secondary }
      : {})
  }
  const owned = together(owns(base), owns(swapped), owns(theirs))
  return { primary, secondary, carried: less(owned, weapons([primary, secondary])) }
}

type Bag = string[]

/** Whether the primary, or fighting with none, leaves no secondary. */
const handsTaken = (c: Character) => c.primary === UNARMED || handsFull(c)

const weapons = (list: (string | null)[]) => list.filter((s): s is string => !!s && s !== UNARMED)

/** Every weapon in the bag, then in hand. */
const owns = (c: Character): Bag => weapons([...(c.carried ?? []), c.primary, c.secondary])

/** A list less one of each entry in another: copies count. */
function less(list: Bag, out: Bag): Bag {
  const left = [...list]
  for (const s of out) if (left.includes(s)) left.splice(left.indexOf(s), 1)
  return left
}

/** One device's list with the other's additions and removals. What both did counts once. */
function together(base: Bag, one: Bag, other: Bag): Bag {
  const added = less(less(other, base), less(one, base))
  const dropped = less(less(base, other), less(base, one))
  return [...less(one, dropped), ...added]
}

/** Whether a device moved a weapon between hand and bag, rather than only picking or dropping one. */
function swaps(base: Character, now: Character): boolean {
  const hand = [base.primary, base.secondary]
  const held = [now.primary, now.secondary]
  const drawn = less(base.carried ?? [], now.carried ?? [])
  const stowed = less(now.carried ?? [], base.carried ?? [])
  return (
    drawn.some(s => held.includes(s) && !hand.includes(s)) ||
    stowed.some(s => hand.includes(s) && !held.includes(s))
  )
}
