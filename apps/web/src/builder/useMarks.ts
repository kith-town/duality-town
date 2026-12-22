/** Marking the sheet in play: each mark is a step Undo can take back, said in a toast. */
import { useEffect, useRef, useState } from 'react'
import { describeMarks, summarize } from './changes'
import type { Character, Derived, Play } from './character'
import type { PlayFn } from './Sheet'
import { asMarked } from './selfCare'
import { allCharacters, updateCharacter } from './store'
import type { Toast } from './UndoToast'
import { shapeOf } from './wilds'

/** What a mark changes. Undo puts these back and leaves notes and folded cards alone. */
const MARKED = [
  'hp',
  'stress',
  'armor',
  'hope',
  'conditions',
  'vault',
  'gold',
  'inventory',
  'spent',
  'feed',
  'used',
  'shortRests',
  'beastform',
  'beastBase',
  'beastTrait',
  'companionStress',
  'counters',
  'prayer',
  'stance',
  'sessions',
  'scars',
  'death',
  'rules',
  'projects'
] as const
type Marks = Pick<Play, (typeof MARKED)[number]>
const marksOf = (p: Play): Marks =>
  Object.fromEntries(MARKED.map(k => [k, p[k]])) as unknown as Marks

export function useMarks(c: Character, d: Derived) {
  const [undo, setUndo] = useState<Marks | null>(null)
  /** A change made at the table: one step of it can be taken back. */
  const [toast, setToast] = useState<Toast | null>(null)
  /** One up for each mark, one down for each Undo: whether an earlier mark still stands. */
  const [depth, setDepth] = useState(0)
  /** The marks as this sheet last left them. */
  const own = useRef('')
  const play: PlayFn = (marks, say) => {
    const patch = asMarked(c.play, marks, d.hp?.value ?? 0)
    if (MARKED.every(k => !(k in patch) || patch[k] === c.play[k])) return
    setUndo(marksOf(c.play))
    setDepth(n => n + 1)
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...patch } }))
    // As it was saved: a new scar takes the Hope above its new maximum with it.
    const saved = allCharacters().find(x => x.id === c.id)
    if (saved) own.current = JSON.stringify(marksOf(saved.play))
    setToast(t => ({
      text: summarize([...(say ? [say] : []), ...describeMarks(c.play, patch, namer)]),
      n: (t?.n ?? 0) + 1
    }))
  }
  // Marks changed by something else (a GM's suggestion, another device): Undo would wipe that too.
  const marks = JSON.stringify(marksOf(c.play))
  const lastSeen = useRef(marks)
  useEffect(() => {
    if (lastSeen.current === marks) return
    lastSeen.current = marks
    if (own.current === marks) return
    setUndo(null)
    setToast(null)
  }, [marks])
  /** Card, ability and campaign-rule names, for the toast's line. */
  const namer = (owner: string) => {
    if (owner.startsWith('card:')) {
      const slug = owner.slice(5)
      return [...d.loadout, ...d.vault].find(k => k.slug === slug)?.name
    }
    if (owner.startsWith('beastform:')) return shapeOf(owner.slice(10), null)?.name
    return undefined
  }
  /** A change that is not a mark (typing, folding a card): no undo step. */
  const quiet: PlayFn = patch =>
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...patch } }))
  const takeBack = () => {
    if (!undo) return
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...undo } }))
    setUndo(null)
    setToast(null)
    setDepth(n => n - 1)
  }
  return { play, quiet, undo, depth, takeBack, toast, closeToast: () => setToast(null) }
}
