/**
 * The wizard: the SRD's creation steps (SRD 2.0 p.4) in the site's two halves. The dark one has who
 * is being made, their numbers so far and the steps; the light one has the step you are on. Most
 * choices are made the same way, from a list whose rows open to be read (`Matrix`). Nothing is
 * gated: any step can be opened in any order, and every change is kept as it is made.
 */
import { useEffect, useRef, useState } from 'react'
import { CardsStep } from './CardsStep'
import { ClassStep } from './ClassStep'
import { type Character, clampPlay, derive, type Play } from './character'
import { type ExampleGroup, ExperiencesStep } from './ExperiencesStep'
import { ArmorStep, WeaponStep } from './GearSteps'
import { Halves } from './Halves'
import { AncestryStep, CommunityStep, TransformationStep } from './HeritageSteps'
import { ownBack } from './homebrew'
import { StoryStep } from './StoryStep'
import { updateCharacter } from './store'
import { TraitsStep } from './TraitsStep'
import { WizardSide } from './WizardSide'
import { type Change, Frame, type FrameCtx, NARROW } from './wizardFrame'
import { noOffhand, PAGES, type Page } from './wizardPages'

/** SRD text the page hands in: each creation step's own words, and each trait's. */
export type SrdNotes = { steps: Record<string, string>; traits: Record<string, string> }

/** Links made before the sub-pages existed. */
const OLD_PAGE: Record<string, Page> = { heritage: 'ancestry', gear: 'primary' }
/** The SRD creation step each page's rules come from. */
const SRD_STEP: Record<Page, string[]> = {
  class: ['1'],
  ancestry: ['2'],
  community: ['2'],
  transformation: [],
  traits: ['3'],
  primary: ['5'],
  secondary: ['5'],
  armor: ['5'],
  experiences: ['7'],
  cards: ['8'],
  story: ['6', '9']
}

const FULL_KEY = 'duality.wizard.text'
/** Rules in the lists short or in full, kept in this browser. */
function useFull(): [boolean, (full: boolean) => void] {
  const [full, setFull] = useState(() => {
    try {
      return localStorage.getItem(FULL_KEY) === 'full'
    } catch {
      return false
    }
  })
  return [
    full,
    next => {
      setFull(next)
      try {
        localStorage.setItem(FULL_KEY, next ? 'full' : 'short')
      } catch {
        // Storage is blocked: the choice lasts for this visit.
      }
    }
  ]
}

/** The fields of the first that are not the same in the second. */
const differing = (was: Record<string, unknown>, now: Record<string, unknown>) =>
  Object.keys(was).filter(k => JSON.stringify(was[k]) !== JSON.stringify(now[k]))

/** A line over the page: what a change cost, with the fields to put back. */
type Notice = { text: string; undo: Partial<Character>; play: Partial<Play>; made: Character }

export default function Builder({
  c,
  step,
  examples,
  notes
}: {
  c: Character
  step: string | undefined
  examples: ExampleGroup[]
  notes?: SrdNotes
}) {
  const d = derive(c)
  const page: Page = PAGES.find(s => s === step) ?? OLD_PAGE[step ?? ''] ?? 'class'
  const set: Change = change => updateCharacter(c.id, change)
  const at = PAGES.indexOf(page)
  // A primary that takes both hands leaves the Secondary page with nothing to choose.
  const skip = (p: Page | undefined, dir: 1 | -1): Page | undefined =>
    p === 'secondary' && noOffhand(c) ? PAGES[PAGES.indexOf(p) + dir] : p
  const [full, setFull] = useFull()
  const [toast, setToast] = useState<Notice | null>(null)
  const [moved, setMoved] = useState(false)
  const last = useRef(page)
  const steps = useRef<HTMLElement>(null)
  // The next step starts at its top: on a phone, under the row of steps, which keeps it in view.
  useEffect(() => {
    const row = steps.current
    const el = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && el && row.scrollWidth > row.clientWidth)
      row.scrollLeft = el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2
    if (last.current === page) return
    last.current = page
    setMoved(true)
    const top = window.matchMedia(NARROW).matches ? row : row?.closest('.halves')
    if (top && top.getBoundingClientRect().top < 0)
      top.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [page])
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 30000)
    return () => window.clearTimeout(t)
  }, [toast])

  const frame: FrameCtx = {
    page,
    prev: skip(PAGES[at - 1], -1),
    next: skip(PAGES[at + 1], 1),
    c,
    set,
    notes: SRD_STEP[page].flatMap(n => {
      const text = notes?.steps[n]
      return text
        ? [{ step: n, title: text.match(/^\*\*(.+?)\.?\*\*/)?.[1] ?? `Step ${n}`, text }]
        : []
    }),
    moved,
    full,
    setFull,
    act: (change, say, keep = []) => {
      let before: Character | undefined
      let after: Character | undefined
      updateCharacter(c.id, x => {
        before = x
        const next = change(x)
        // The marks as they will be saved, so an Undo has any that no longer fit.
        after = next === x ? x : clampPlay(next)
        return after
      })
      if (!before || !after || before === after) return
      const was = before as unknown as Record<string, unknown>
      const now = after as unknown as Record<string, unknown>
      const changed = differing(was, now).filter(k => k !== 'updatedAt')
      const text = say?.(before, after)
      if (text) {
        // Undo puts back only what this change touched, so later edits elsewhere stand.
        const back = changed.filter(k => k !== 'play' && !keep.includes(k as keyof Character))
        const played = before.play as unknown as Record<string, unknown>
        const marks = differing(played, after.play as unknown as Record<string, unknown>)
        setToast({
          text,
          undo: Object.fromEntries(back.map(k => [k, was[k]])),
          play: Object.fromEntries(marks.map(k => [k, played[k]])),
          made: after
        })
      } else {
        // A newer change to the same fields makes the old way back wrong.
        // The two hands are one choice: a primary put back could take both.
        const hands = changed.some(k => k === 'primary' || k === 'secondary')
        const touched = hands ? [...changed, 'primary', 'secondary'] : changed
        setToast(t => (t && touched.some(k => k in t.undo) ? null : t))
      }
    }
  }
  const undo = ({ undo, play, made }: Notice) => {
    updateCharacter(c.id, x => ({
      ...x,
      ...undo,
      ...ownBack(x, undo, made),
      play: { ...x.play, ...play }
    }))
    setToast(null)
  }
  const props = { c, d, set }
  return (
    <Halves className="wz" side={<WizardSide {...props} page={page} steps={steps} />}>
      <Frame.Provider value={frame}>
        {page === 'class' && <ClassStep {...props} />}
        {page === 'ancestry' && <AncestryStep {...props} />}
        {page === 'community' && <CommunityStep {...props} />}
        {page === 'transformation' && <TransformationStep {...props} />}
        {page === 'traits' && <TraitsStep {...props} traitNotes={notes?.traits ?? {}} />}
        {page === 'primary' && <WeaponStep {...props} slot="primary" />}
        {page === 'secondary' && <WeaponStep {...props} slot="secondary" />}
        {page === 'armor' && <ArmorStep {...props} />}
        {page === 'experiences' && <ExperiencesStep {...props} examples={examples} />}
        {page === 'cards' && <CardsStep {...props} />}
        {page === 'story' && <StoryStep {...props} />}
      </Frame.Provider>
      <div className={toast ? 'wz-toast' : 'wz-toast empty'} role="status">
        {toast && (
          <>
            <span>{toast.text}</span>
            <button type="button" className="go" onClick={() => undo(toast)}>
              Undo
            </button>
            <button
              type="button"
              className="wz-toast-x"
              aria-label="Dismiss"
              onClick={() => setToast(null)}
            >
              ×
            </button>
          </>
        )}
      </div>
    </Halves>
  )
}
