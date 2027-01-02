/**
 * The sheet's dice, in one tray at the corner of the screen, in three steps.
 *
 * One, "What are you rolling?" (`RollPick.tsx`), from the floating Roll. Two, the choices
 * that change this roll, what they spend, and one Roll button; a weapon's Attack and a
 * card's Cast open here. Three, the result: what to tell the GM, what it marked on the
 * sheet, with an Undo, and the damage when it hits.
 */

import { useEffect, useRef, useState } from 'react'
import { sayAfter } from '../lib/sayAfter'
import type { Character, Derived } from './character'
import { AnyDice, Done, Go, HelpAlly } from './LooseDice'
import type { Party } from './party'
import { RollFoot } from './RolledFaces'
import { RollPick } from './RollPick'
import { RollSteps } from './RollSteps'
import type { RollAsk } from './rollAsk'
import { type RollLog, useTableRolls } from './rollLog'
import type { Choice } from './rollPicks'
import type { PlayFn } from './Sheet'
import { useTrayFocus } from './trayFocus'
import { useAlone } from './useAlone'
import { WindowHead } from './Window'

/** Step one, or one of its lines that is no Duality roll. */
type Page = keyof typeof PAGES | { name: string; line: string }
const PAGES = { pick: 'What are you rolling?', help: 'Help an Ally', dice: 'Other dice' }

export function DiceTray({
  c,
  d,
  ask,
  setAsk,
  mark,
  depth,
  undo,
  open,
  setOpen,
  rolls: { log, keep },
  party,
  die
}: {
  c: Character
  d: Derived
  ask: RollAsk | null
  setAsk: (ask: RollAsk | null) => void
  /** Marks the sheet, as one step Undo can take back. */
  mark: PlayFn
  /** Counts the sheet's marks, less those undone. */
  depth: number
  /** Takes back the sheet's last mark; null with none to take back. */
  undo: (() => void) | null
  open: boolean
  setOpen: (open: boolean) => void
  rolls: RollLog
  /** The campaign's other characters, when this one is assigned to a campaign. */
  party?: Party | null
  /** Opens the death moves, in a window of their own; null where they aren't the reader's to make. */
  die: (() => void) | null
}) {
  const [page, setPage] = useState<Page>('pick')
  /** Whether the ask has been rolled. */
  const [done, setDone] = useState(false)
  const { say, told } = useTableRolls(keep, c, party)
  /** Counts the asks: each is a roll of its own, even of the same thing. */
  const [asked, setAsked] = useState({ ask, n: 0 })
  if (asked.ask !== ask) setAsked({ ask, n: asked.n + 1 })
  useEffect(() => {
    if (ask) setOpen(true)
  }, [ask])

  /** What a line of step one threw at once; an ask from the sheet comes before it. */
  const said = !ask && typeof page === 'object' ? page : null
  const { tray, go } = useTrayFocus(open, ask ? `${asked.n}` : said ? said.name : `${page}`)

  /** Step one again, whatever was open. */
  const back = () => {
    setPage('pick')
    setAsk(null)
  }
  const close = () => {
    setOpen(false)
    back()
  }
  /** A line of step one: a roll to set up, dice thrown at once, or the death moves. */
  const take = (choice: Choice) => {
    if ('ask' in choice) return setAsk(choice.ask)
    if ('death' in choice) {
      close()
      return die?.()
    }
    const { patch, line } = choice.toss()
    mark(patch, choice.name)
    sayAfter(`${choice.name}: ${line}`)
    setPage({ name: choice.name, line })
  }
  const name = ask ? (ask.name ?? ask.label) : said ? said.name : PAGES[page as keyof typeof PAGES]
  const first = !ask && page === 'pick'

  const shut = useRef(close)
  shut.current = close
  // Escape closes it from anywhere on the page, but for what has an Escape of its own.
  useEffect(() => {
    if (!open) return
    const byKey = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        document.querySelector('dialog[open], st-dialog[open]')
      )
        return
      if (document.activeElement?.closest('st-stop-sign')) return
      shut.current()
    }
    window.addEventListener('keydown', byKey)
    return () => window.removeEventListener('keydown', byKey)
  }, [open])
  useAlone(tray, open)

  if (!open) return null

  return (
    <section className="win dice" aria-label="Dice" ref={tray} tabIndex={-1}>
      <WindowHead
        title={name}
        about={ask?.about}
        back={!first && !said && !(ask && done) ? { label: 'Back', press: back } : undefined}
        close={close}
        closes="Close the dice"
      />

      {first ? (
        <RollPick
          c={c}
          d={d}
          dies={die !== null}
          take={take}
          roll={setAsk}
          help={() => setPage('help')}
          dice={() => setPage('dice')}
        />
      ) : said ? (
        <div className="win-body">
          <p className="dice-tell">{said.line}</p>
          <Go>
            <Done onClick={close} />
          </Go>
        </div>
      ) : !ask && page === 'help' ? (
        <HelpAlly {...{ c, d, mark, told, go, tray, close }} keep={say} />
      ) : !ask ? (
        <AnyDice {...{ told, go, close }} keep={say} />
      ) : (
        <RollSteps
          key={asked.n}
          {...{ c, d, ask, mark, depth, undo, go, tray, keep, close, party }}
          step={setDone}
        />
      )}

      <RollFoot log={first ? log : []} credit={!!said || (!!ask && done)} />
    </section>
  )
}
