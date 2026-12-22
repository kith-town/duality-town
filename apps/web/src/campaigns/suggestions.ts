/**
 * Changes a GM suggests to a player's character (docs/adr/004-live-table.md).
 * The GM drafts them on the player's sheet; the room keeps them until the
 * owner applies one to their own sheet or turns it down. Nothing here writes:
 * these are the rules both sides read.
 */
import type { Character } from '../builder/character'
import { modeText } from '../builder/projects'
import {
  type ProjectChange,
  SUGGESTED_MARKS,
  type SuggestedMark,
  type Suggestion
} from '../table/protocol'

export const MARK_LABEL: Record<SuggestedMark, string> = {
  hp: 'Hit Points marked',
  stress: 'Stress marked',
  hope: 'Hope',
  armor: 'Armor Slots marked'
}

/** What a GM is drafting: new values for the marks, the conditions, project countdowns, a note. */
export type Draft = {
  marks: Record<SuggestedMark, number>
  conditions: string[]
  projects: ProjectChange[]
  note: string
}

const projectsOf = (c: Character): ProjectChange[] =>
  (c.play.projects ?? []).map(({ id, name, start, value, roll }) => ({
    id,
    name,
    start,
    value,
    roll
  }))

export const draftOf = (c: Character): Draft => ({
  marks: {
    hp: c.play.hp,
    stress: c.play.stress,
    hope: c.play.hope,
    armor: c.play.armor
  },
  conditions: [...c.play.conditions],
  projects: projectsOf(c),
  note: ''
})

/** A drafted project's countdown made a new size: the progress made so far is kept. */
export function resize(p: ProjectChange, start: number): ProjectChange {
  const done = p.start - p.value
  return { ...p, start, value: Math.max(0, start - done) }
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every(x => b.includes(x))

/** The parts of a draft that differ from the sheet now, or null when nothing does. */
export function partsOf(c: Character, d: Draft): Omit<Suggestion, 'id' | 'to' | 'at'> | null {
  const out: Omit<Suggestion, 'id' | 'to' | 'at'> = {}
  const marks: Partial<Record<SuggestedMark, number>> = {}
  for (const k of SUGGESTED_MARKS) if (d.marks[k] !== c.play[k]) marks[k] = d.marks[k]
  if (Object.keys(marks).length) out.marks = marks
  if (!sameSet(d.conditions, c.play.conditions)) out.conditions = d.conditions
  const now = projectsOf(c)
  const projects = d.projects.filter(p => {
    const was = now.find(x => x.id === p.id)
    return was && (was.start !== p.start || was.value !== p.value || was.roll !== p.roll)
  })
  if (projects.length) out.projects = projects
  const note = d.note.trim()
  if (note) out.note = note
  return out.marks || out.conditions || out.projects || out.note ? out : null
}

/** Whether applying a suggestion would change the sheet (a note alone does not). */
export const changesSheet = (s: Suggestion) => !!s.marks || !!s.conditions || !!s.projects?.length

/** The character with a suggestion applied. The Builder's store clamps the marks. */
export function applySuggestion(c: Character, s: Suggestion): Character {
  return {
    ...c,
    play: {
      ...c.play,
      ...s.marks,
      // Marks are not one hit: the player ends a stance themselves if the damage was Severe.
      ...(s.conditions ? { conditions: [...s.conditions] } : {}),
      ...(s.projects
        ? {
            projects: (c.play.projects ?? []).map(p => {
              const to = s.projects?.find(x => x.id === p.id)
              return to
                ? { ...p, start: to.start, value: Math.min(to.value, to.start), roll: to.roll }
                : p
            })
          }
        : {})
    }
  }
}

/** A suggestion in words, one line per change, measured against the sheet as it is now. */
export function linesOf(s: Suggestion, c: Character | null): string[] {
  const lines: string[] = []
  for (const k of SUGGESTED_MARKS) {
    const to = s.marks?.[k]
    if (to === undefined) continue
    const from = c?.play[k]
    lines.push(
      from === undefined || from === to
        ? `${MARK_LABEL[k]}: ${to}`
        : `${MARK_LABEL[k]}: ${from} → ${to}`
    )
  }
  for (const p of s.projects ?? []) {
    const was = c?.play.projects?.find(x => x.id === p.id)
    const parts: string[] = []
    if (!was || was.start !== p.start || was.value !== p.value)
      parts.push(
        was
          ? `${was.value} of ${was.start} left → ${p.value} of ${p.start}`
          : `${p.value} of ${p.start} left`
      )
    if (!was || was.roll !== p.roll) parts.push(modeText(p).toLowerCase())
    if (parts.length) lines.push(`Project ${p.name}: ${parts.join(', ')}`)
  }
  if (s.conditions)
    lines.push(
      s.conditions.length ? `Conditions: ${s.conditions.join(', ')}` : 'Clear every condition'
    )
  return lines
}
