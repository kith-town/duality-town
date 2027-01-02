/**
 * A player who is out of the session being played (`server/absence.ts`), as their GM's page has it:
 * asked as their sheet opens and about every minute, and the rolls made for them meanwhile.
 */
import { useEffect, useRef, useState } from 'react'
import type { Party } from '../builder/party'
import type { Absence, RollSaid } from '../table/protocol'
import { markOut, readAbsence, rollFor } from '../table/tables'

const EVERY_MS = 60_000

export type StandIn = {
  /** As the site last said, null until it has. The Worker asks again on every roll. */
  absence: Absence | null
  /** The GM's "Out today". */
  mark: (out: boolean) => void
  /** Why the last mark wasn't kept, or the last roll wasn't once they were back. */
  failed: string | null
  /** That was read. */
  clear: () => void
  /** How a roll for them reaches the campaign. */
  rolls: Required<Pick<Party, 'share' | 'gm'>>
}

/** `on`: whoever is asking runs the campaign, and it is a player's sheet. */
export function useStandIn(table: string, account: string, on: boolean): StandIn {
  const sheet = `${table}:${account}`
  const [told, setTold] = useState<{ sheet: string; absence: Absence } | null>(null)
  const [failed, setFailed] = useState<{ sheet: string; why: string } | null>(null)
  const [refused, setRefused] = useState<{ sheet: string; id: string; why: string } | null>(null)
  /** Counts what was asked: only the latest answer is heard. */
  const asked = useRef(0)
  const hear = (answer: Promise<Absence>, no: (error: Error) => void) => {
    const n = ++asked.current
    answer.then(
      absence => n === asked.current && setTold({ sheet, absence }),
      error => n === asked.current && no(error as Error)
    )
  }
  // One that fails takes nothing away: the dice may be out.
  const ask = () => hear(readAbsence(table, account), () => {})
  const open = useRef(sheet)
  open.current = sheet
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked anew for another sheet alone
  useEffect(() => {
    if (!on) return
    ask()
    const look = () => document.visibilityState === 'visible' && ask()
    const timer = setInterval(look, EVERY_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      asked.current++
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [sheet, on])
  const share = (roll: RollSaid) => {
    const id = crypto.randomUUID()
    rollFor(table, account, { id, roll }).catch((error: Error) => {
      const why = `${error.message}.`.replace(/([.!?])\.$/, '$1')
      // What the roll spends is marked before the campaign answers.
      setRefused({ sheet, id, why: `${why} Undo takes back what this roll marked.` })
      // They may be back.
      if (open.current === sheet) ask()
    })
    return id
  }
  const absence = on && told?.sheet === sheet ? told.absence : null
  // While they are out the dice tray says why a roll was refused; after, it is gone.
  const wrong = failed ?? (absence?.out ? null : refused)
  const clear = () => {
    setFailed(null)
    setRefused(null)
  }
  return {
    absence,
    mark: out => {
      clear()
      hear(markOut(table, account, out), error => setFailed({ sheet, why: error.message }))
    },
    failed: wrong?.sheet === sheet ? wrong.why : null,
    clear,
    rolls: { share, gm: { refused } }
  }
}
