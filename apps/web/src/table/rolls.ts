/** A campaign's rolls as a page lists them: the room's newest, and the older ones read so far. */
import type { RollRow } from 'kithtown/ui/roll-list'
import { useEffect, useMemo, useState } from 'react'
import type { RollPage, TableRoll, TableSnapshot } from './protocol'
import { readRolls } from './tables'

/** What a page has read past the room's newest, with the session it was read in. */
export type Read = RollPage & { session: number }
type Table = Pick<TableSnapshot, 'rolls' | 'moreRolls' | 'session'>

/** `read` under the room's newest rolls. Null when they don't meet: what came between is still to read. */
export function joined(read: Read, { rolls = [], moreRolls, session }: Table): Read | null {
  const newest = new Set(rolls.map(roll => roll.id))
  if (!moreRolls || !read.rolls.some(roll => newest.has(roll.id))) return null
  const older = read.rolls.filter(roll => !newest.has(roll.id))
  return {
    // A session started since lets go of Fear nobody added (`src/server/table/room.ts`).
    rolls: [
      ...rolls,
      ...(read.session === session ? older : older.map(roll => ({ ...roll, fear: 0 })))
    ],
    more: read.more,
    session
  }
}

/** A roll as the kit's list shows it. `gm`: with its Fear to add. */
export const rowOf = (roll: TableRoll, gm: boolean): RollRow => ({
  id: roll.id,
  at: roll.at,
  who: roll.player ?? roll.who,
  ...(roll.player === undefined ? {} : { character: roll.who }),
  what: roll.label,
  result: roll.result,
  detail: roll.detail,
  tone: roll.tone,
  ...(roll.byGm ? { byGm: true } : {}),
  ...(gm && roll.fear > 0
    ? {
        action: {
          label: `+${roll.fear} Fear`,
          name: `Add ${roll.fear} Fear from ${roll.who}’s roll`
        }
      }
    : {})
})

export function useRolls(table: TableSnapshot, gm: boolean) {
  const [read, setRead] = useState<Read | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => setRead(was => was && joined(was, table)), [table])
  const { rolls, more } = useMemo(
    () =>
      (read && joined(read, table)) ?? { rolls: table.rolls ?? [], more: table.moreRolls === true },
    [read, table]
  )
  const older = async () => {
    const last = rolls.at(-1)
    if (!last || busy) return
    setBusy(true)
    setFailed(null)
    try {
      const page = await readRolls(table.id, last.id)
      setRead(was => ({
        rolls: [...(was?.rolls ?? rolls), ...page.rolls],
        more: page.more,
        session: was?.session ?? table.session
      }))
    } catch (e) {
      setFailed((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  /** The Fear of roll `id` was added: the room says so of its newest alone. */
  const took = (id: string) =>
    setRead(
      was =>
        was && {
          ...was,
          rolls: was.rolls.map(roll => (roll.id === id ? { ...roll, fear: 0 } : roll))
        }
    )
  return {
    rows: useMemo(() => rolls.map(roll => rowOf(roll, gm)), [rolls, gm]),
    more,
    busy,
    failed,
    older,
    took
  }
}
