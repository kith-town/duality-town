/**
 * The character sheet for play, in the shape of the site's own mark: a dark half and a light one.
 * The dark half holds what you mark (`DarkHalf.tsx`) and stays in view; the light half holds what
 * you do (`LightHalf.tsx`), a page at a time. There are no boxes and no lines between things: a
 * thing's side says what sort of thing it is, and small print waits in a note on its name
 * (`Note.tsx`). On a phone the halves stack, under the name, the tabs and the numbers
 * (`PhoneHead.tsx`). Undo and Roll float at the corner of the screen, or on a phone's bar. A campaign adds only a page, the
 * Party, so the sheet is the same wherever it is opened.
 */

import type { LogRow } from 'kithtown/saving'
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Afloat } from '../lib/Afloat'
import { useMedia } from '../lib/useMedia'
import { contextOf, countedIn } from './abilities'
import { type Character, derive, type Play, REQUIRED_STEPS, stepsDone } from './character'
import { DarkHalf } from './DarkHalf'
import { DiceTray } from './Dice'
import type { Desk } from './desk'
import type { Hands } from './hands'
import { DeathMove } from './LastMarks'
import { LightHalf } from './LightHalf'
import { PhoneHead } from './PhoneHead'
import { PHONE } from './PhoneTop'
import type { Party } from './party'
import { RestDialog } from './Rest'
import type { RollAsk } from './rollAsk'
import { DiceButton, useRollLog } from './rollLog'
import { PrintDialog, ShareDialog } from './Share'
import { href, type SheetPage } from './store'
import { UndoToast } from './UndoToast'
import { useMarks } from './useMarks'
import { usePrinting } from './usePrinting'
import { useTall } from './useTall'

const SHEET_PAGES: readonly (readonly [SheetPage, string])[] = [
  ['sheet', 'Play'],
  ['features', 'Features'],
  ['gear', 'Gear'],
  ['story', 'Story'],
  ['log', 'Log']
]

/** In a campaign, the Party after them: last, so it moves no other tab when the campaign answers. */
const PARTY_PAGES: typeof SHEET_PAGES = [...SHEET_PAGES, ['party', 'Party']]

/** The pages by name, for the browser's tab. */
export const PAGE_NAMES = Object.fromEntries(PARTY_PAGES) as Record<SheetPage, string>

/**
 * A mark. `say` names it ahead of what changed, in the Undo toast's line; `hands` are the
 * weapons held after it, when it swaps them. `stays` keeps that line until the next change.
 */
export type PlayFn = (patch: Partial<Play>, say?: string, hands?: Hands, stays?: boolean) => void

/** A seat's sheet inside a campaign (`SeatSheet.tsx`): the campaign's own pieces, in their places on it. */
export type AtTable = {
  /** Back to the campaign, where the Builder's ‹ goes back to the roster. */
  back: { href: string; label: string }
  /** Who plays it, a line under the class and heritage. */
  line: ReactNode
  /** Beside Print: the owner's way into the Builder. */
  actions?: ReactNode
}

/**
 * `gm`: a player's sheet in their GM's hands (`campaigns/SeatSheet.tsx`). Every mark can be made,
 * and what is the player's own to do (roll, rest, level up, build, share) is not there, but for
 * rolls and rests while that player is out.
 * `readOnly`: someone else's sheet, opened from its shared link. Everything
 * reads as it does for the owner, but nothing can be marked or changed, and
 * the owner's own controls (rest, level up, edit, dice) are not there.
 */
export default function Sheet({
  c,
  readOnly = false,
  gm = null,
  gmEdits = gm?.edits ?? null,
  party = null,
  page = 'sheet',
  at = p => (p === 'sheet' ? href.sheet(c.id) : href.sheetPage(c.id, p)),
  table = null,
  campaign,
  lead,
  notice
}: {
  c: Character
  readOnly?: boolean
  /** The campaign's GM: the edits they made of it, and whether they roll for its player. */
  gm?: { edits: readonly LogRow[]; rolls: boolean } | null
  /** The GM's edits, as the Log lists them: on the player's own sheet, what their account has. */
  gmEdits?: readonly LogRow[] | null
  /** The other characters in the campaign this one is assigned to (`party.ts`). */
  party?: Party | null
  /** Which of the sheet's pages this address shows. */
  page?: SheetPage
  /** Each page's address: the Builder's by default, a campaign's for a seat's sheet. */
  at?: (p: SheetPage) => string
  /** A seat's sheet in a campaign: its back link, player, actions and notice. */
  table?: AtTable | null
  /** The campaign their own character plays in: its page and its Fear. */
  campaign?: { href: string; name: string; fear?: number } | undefined
  /** On someone else's sheet: who may change it, one row over the name. */
  lead?: ReactNode
  /** Over every page: the campaign that waits for the player's own character. */
  notice?: ReactNode
}) {
  const d = derive(c)
  const own = !readOnly && !gm
  const mayRoll = !readOnly && (!gm || gm.rolls)
  /** The Party's own address keeps its tab while the campaign is still answering. */
  const pages = party || page === 'party' ? PARTY_PAGES : SHEET_PAGES
  /** What the dice tray has been asked to roll. */
  const [ask, setAsk] = useState<RollAsk | null>(null)
  const [diceOpen, setDiceOpen] = useState(false)
  const rolls = useRollLog(c.id, c.play.sessions)
  const [resting, setResting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [toPrint, setToPrint] = useState(false)
  /** The death moves are open. */
  const [dying, setDying] = useState(false)
  const { play, quiet, undo, depth, takeBack, toast, closeToast } = useMarks(c, d)
  const printing = usePrinting()
  const stay = useTall<HTMLDivElement>()
  const phone = useMedia(PHONE)

  const used = c.play.used ?? []
  const counters = c.play.counters ?? {}
  const desk: Desk = {
    c,
    d,
    readOnly,
    own,
    rolls: mayRoll,
    party,
    play,
    quiet,
    roll: setAsk,
    deal: {
      x: contextOf(d),
      counters,
      setCounter: (key, n) => play({ counters: { ...counters, [key]: n } }),
      /** A limited use, spent or given back. */
      uses: {
        used,
        toggle: key =>
          play({ used: used.includes(key) ? used.filter(k => k !== key) : [...used, key] })
      },
      counted: countedIn(d)
    }
  }
  const hpMax = d.hp?.value ?? 0
  const last = hpMax > 0 && c.play.hp >= hpMax
  // Marks cleared some other way: the next last Hit Point asks afresh.
  if (dying && !last) setDying(false)
  // What opened the death moves may be gone when they close: the keyboard goes on from beside it.
  const wasDying = useRef(false)
  useEffect(() => {
    const closed = wasDying.current && !dying
    wasDying.current = dying
    if (!closed || (document.activeElement && document.activeElement !== document.body)) return
    const next = document.querySelectorAll<HTMLElement>(
      '.last-mark button, .ph-dying button, .sheet-tabs [aria-current]'
    )
    ;[...next].find(x => x.offsetParent)?.focus()
  }, [dying])
  // The player is back: what the GM had open for them doesn't open again by itself.
  useEffect(() => {
    if (mayRoll) return
    setAsk(null)
    setDiceOpen(false)
    setResting(false)
  }, [mayRoll])
  /** Over the sheet, on a phone: over its marks too, which come before the light half there. */
  const over = phone && notice
  return (
    <>
      {phone && (
        <PhoneHead
          desk={desk}
          table={table}
          pages={pages}
          page={page}
          at={at}
          marks={stay}
          dying={last && own && !c.play.death?.line ? () => setDying(true) : null}
        />
      )}
      <div className={`sheet halves${readOnly ? ' readonly' : ''}`} data-page={page}>
        {over && <div className="sheet-lead of-gm">{notice}</div>}
        {lead && <div className="sheet-lead">{lead}</div>}
        <DarkHalf
          desk={desk}
          table={table}
          campaign={campaign}
          stay={stay}
          dying={dying}
          die={() => setDying(true)}
        />
        <LightHalf
          desk={desk}
          page={page}
          pages={pages}
          at={at}
          ready={stepsDone(c) === REQUIRED_STEPS.length}
          table={table}
          notice={over ? null : notice}
          log={mayRoll ? rolls.log : []}
          gmEdits={gmEdits}
          printing={printing}
          rest={() => setResting(true)}
          print={() => setToPrint(true)}
          share={() => setSharing(true)}
        />
      </div>
      {!readOnly && (
        <Afloat>
          <span className="fabs">
            {undo !== null && (
              <Button native>
                <button
                  type="button"
                  className="btn fab-undo"
                  title={`Undo: ${undo}`}
                  onClick={takeBack}
                >
                  Undo
                </button>
              </Button>
            )}
            {mayRoll && <DiceButton log={rolls.log} onOpen={() => setDiceOpen(true)} />}
          </span>
        </Afloat>
      )}
      {mayRoll && (
        <DiceTray
          c={c}
          d={d}
          ask={ask}
          setAsk={setAsk}
          mark={play}
          depth={depth}
          undo={undo === null ? null : takeBack}
          open={diceOpen}
          setOpen={setDiceOpen}
          rolls={rolls}
          party={party}
          die={own ? () => setDying(true) : null}
        />
      )}
      {dying && last && (
        <DeathMove {...{ c, d, play, party }} keep={rolls.keep} close={() => setDying(false)} />
      )}
      {resting && mayRoll && (
        <RestDialog
          c={c}
          d={d}
          mark={(patch, say) => play(patch, say, undefined, true)}
          close={() => setResting(false)}
          party={party}
          sessions={own}
        />
      )}
      {toPrint && <PrintDialog c={c} close={() => setToPrint(false)} />}
      {sharing && <ShareDialog c={c} close={() => setSharing(false)} />}
      {!readOnly && <UndoToast toast={toast} onUndo={takeBack} onClose={closeToast} />}
    </>
  )
}
