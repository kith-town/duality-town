/** Marking the sheet in play: each mark is a step Undo can take back, said in a toast. */
import { useEffect, useRef, useState } from 'react'
import { sayAfter } from '../lib/sayAfter'
import { describeMarks, summarize } from './changes'
import type { Character, Derived, Play } from './character'
import { dropHybrid } from './classPools'
import { type Hands, handsOf } from './hands'
import type { PlayFn } from './Sheet'
import { asMarked } from './selfCare'
import { characterNow, updateCharacter } from './store'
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
  'hybrid',
  'companionStress',
  'counters',
  'prayer',
  'stance',
  'picks',
  'contacts',
  'sessions',
  'scars',
  'death',
  'rules',
  'projects',
  'bonuses'
] as const
type Marks = Pick<Play, (typeof MARKED)[number]>
/** What one step can take back: the marks, and the weapons held. */
type Step = { marks: Marks; hands: Hands; said: string }
/** Changes whose way back stays in sight until the next one: a death move, and what is carried. */
const WEIGHTY = ['death', 'scars', 'inventory'] as const
/** How many steps back Undo goes: a wrong mark is often seen a roll or two later. */
const KEPT = 10
const marksOf = (p: Play): Marks =>
  Object.fromEntries(MARKED.map(k => [k, p[k]])) as unknown as Marks

const stateOf = (c: Character) => ({ marks: marksOf(c.play), hands: handsOf(c) })

export function useMarks(c: Character, d: Derived) {
  /** The last steps, the newest at the end. */
  const [steps, setSteps] = useState<Step[]>([])
  /** What the newest step did, until it is dismissed. */
  const [toast, setToast] = useState<Toast | null>(null)
  /** One up for each mark, one down for each Undo: whether an earlier mark still stands. */
  const [depth, setDepth] = useState(0)
  /** The marks as this sheet last left them. */
  const own = useRef('')
  const play: PlayFn = (marks, say, hands, stays = false) => {
    const hpMax = d.hp?.value ?? 0
    const patch = dropHybrid(c, d, asMarked(c.play, marks, hpMax))
    if (!hands && MARKED.every(k => !(k in patch) || patch[k] === c.play[k])) return
    const last = hpMax > 0 && c.play.hp < hpMax && (patch.hp ?? 0) >= hpMax
    const changes = describeMarks(c.play, patch, namer).map(line =>
      last && /^Marked .*Hit Points?$/.test(line) ? 'Last Hit Point marked' : line
    )
    const said = summarize([...(say ? [say] : []), ...changes])
    setSteps(was => [...was, { ...stateOf(c), said }].slice(-KEPT))
    setDepth(n => n + 1)
    updateCharacter(c.id, x => ({ ...x, ...hands, play: { ...x.play, ...patch } }))
    settle()
    const keeps = stays || WEIGHTY.some(k => k in patch && patch[k] !== c.play[k])
    setToast(t => ({
      text: said,
      n: (t?.n ?? 0) + 1,
      ...(keeps ? { ms: Number.POSITIVE_INFINITY } : {})
    }))
  }
  /** The marks are as this sheet left them. As saved: a new scar takes the Hope above its new maximum with it. */
  const settle = () => {
    const saved = characterNow(c.id)
    if (saved) own.current = JSON.stringify(stateOf(saved))
  }
  // Marks changed by something else (a GM's edit, another device): Undo would wipe that too.
  const marks = JSON.stringify(stateOf(c))
  const lastSeen = useRef(marks)
  useEffect(() => {
    if (lastSeen.current === marks) return
    lastSeen.current = marks
    if (own.current === marks) return
    setSteps([])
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
    const last = steps.at(-1)
    if (!last) return
    updateCharacter(c.id, x => ({ ...x, ...last.hands, play: { ...x.play, ...last.marks } }))
    settle()
    setSteps(was => was.slice(0, -1))
    setToast(null)
    setDepth(n => n - 1)
    sayAfter('Undone')
  }
  /** What Undo would take back next, in words; null with nothing to take back. */
  const undo = steps.at(-1)?.said ?? null
  return { play, quiet, undo, depth, takeBack, toast, closeToast: () => setToast(null) }
}
