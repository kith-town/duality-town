/**
 * A Summoner's circles, in The Void's playtest: each is a feature named "Second Circle — Angel",
 * and the sheet counts the Entities in it under that feature, in `play.counters`.
 */
const CIRCLE = /^(First|Second|Third|Fourth) Circle — (.+)$/

/** The circle a feature is, and what it holds; null for any other feature. */
export function circleOf(name: string): { at: string; holds: string } | null {
  const [, at, holds] = name.match(CIRCLE) ?? []
  return at && holds ? { at, holds } : null
}

const nameOf = (owner: string) => owner.slice(owner.lastIndexOf(':') + 1)

/** How many of one sort of Entity are summoned. */
export const entitiesIn = (counters: Record<string, number> | undefined, holds: string): number =>
  Object.entries(counters ?? {}).reduce(
    (n, [owner, held]) => n + (circleOf(nameOf(owner))?.holds === holds ? held : 0),
    0
  )

/** How many Entities are summoned in every circle but this one: they share one limit, the level. */
export const entitiesElse = (
  held: { name: string; owner: string }[],
  counters: Record<string, number>,
  owner: string
): number =>
  held.reduce(
    (n, f) => n + (f.owner !== owner && circleOf(f.name) ? (counters[f.owner] ?? 0) : 0),
    0
  )
