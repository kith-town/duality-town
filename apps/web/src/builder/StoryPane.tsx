/**
 * The Story page: the writing, and the picture, read and written in place. The notes and
 * the long-term projects sit beside them where there is room.
 */
import { type ReactNode, useState } from 'react'
import { Artwork } from './Artwork'
import type { Character, Derived } from './character'
import { Projects } from './ProjectsCard'
import type { PlayFn } from './Sheet'
import { Answers } from './SheetCards'
import { updateCharacter } from './store'
import type { Printing } from './usePrinting'

type Told = 'description' | 'background' | 'connections'

/** A part of the story under its own heading, with what changes it at the end of the line. */
function Part({ name, act, children }: { name: string; act?: ReactNode; children: ReactNode }) {
  return (
    <section className="tale" aria-label={name}>
      <div className="part-head">
        <h2>{name}</h2>
        {act}
      </div>
      {children}
    </section>
  )
}

export function StoryPane({
  c,
  d,
  play,
  quiet,
  readOnly,
  printing
}: {
  c: Character
  d: Derived
  play: PlayFn
  quiet: PlayFn
  readOnly: boolean
  printing: Printing
}) {
  const cards: { key: Told; type: string; questions: string[] | undefined; answers: string[] }[] = [
    { key: 'description', type: 'Description', questions: [LOOKS], answers: [c.description ?? ''] },
    {
      key: 'background',
      type: 'Background',
      questions: d.cls?.backgroundQuestions,
      answers: c.background
    },
    {
      key: 'connections',
      type: 'Connections',
      questions: d.cls?.connections,
      answers: c.connections
    }
  ]
  const told = cards.filter(x => x.answers.some(a => a?.trim()))
  return (
    <fieldset className="ro-lock pane-body two" disabled={readOnly}>
      <div className="story-told">
        {(readOnly && !printing ? told : cards).map(({ key, ...card }) => (
          <Writing key={key} {...card} c={c} at={key} readOnly={readOnly} printing={printing} />
        ))}
        {readOnly && !printing && !told.length && (
          <p className="says">Their player has not written a story yet.</p>
        )}
      </div>
      <div className="story-side">
        {!readOnly && (
          <Part name="Notes">
            <textarea
              className="notes"
              rows={3}
              value={c.play.notes}
              aria-label="Notes"
              placeholder="Temporary effects, session notes, names to remember"
              onChange={e => quiet({ notes: e.target.value })}
            />
            {/* A text box prints only what shows in it: the paper gets the words. */}
            <p className="notes-print print-only">{c.play.notes}</p>
          </Part>
        )}
        <Projects list={c.play.projects ?? []} play={play} readOnly={readOnly} />
      </div>
    </fieldset>
  )
}

/** One part of the story: its answers, and the boxes to write them in when its button is pressed. */
function Writing({
  c,
  at,
  type,
  questions,
  answers,
  readOnly,
  printing
}: {
  c: Character
  at: Told
  type: string
  questions: string[] | undefined
  answers: string[]
  readOnly: boolean
  printing: Printing
}) {
  const [writing, setWriting] = useState(false)
  const empty = !answers.some(a => a?.trim())
  const change = !readOnly && !printing
  return (
    <Part
      name={type}
      act={
        change &&
        !!questions?.length && (
          <button
            type="button"
            className="lnk"
            aria-label={`${writing ? 'Done with' : empty ? 'Write' : 'Edit'} ${type.toLowerCase()}`}
            onClick={() => setWriting(!writing)}
          >
            {writing ? 'Done' : empty ? 'Write' : 'Edit'}
          </button>
        )
      }
    >
      {at === 'description' && change && c.portrait && <Artwork c={c} edit />}
      {writing && change ? (
        questions?.map((q, i) => (
          <label key={q} className="question">
            <span>{q}</span>
            <textarea
              rows={2}
              value={answers[i] ?? ''}
              onChange={e => updateCharacter(c.id, x => written(x, at, i, e.target.value))}
            />
          </label>
        ))
      ) : (
        <Answers
          questions={questions}
          answers={answers}
          all={printing === 'blank' || (change && !empty)}
        />
      )}
    </Part>
  )
}

/** The character with one answer changed. */
export function written(c: Character, at: Told, i: number, text: string): Character {
  if (at === 'description') return { ...c, description: text }
  const list = [...c[at]]
  list[i] = text
  return { ...c, [at]: Array.from(list, a => a ?? '') }
}

/** What the description is of. */
const LOOKS = 'What do they look like? Clothes, eyes, body, skin, attitude.'

/** The Builder's box for it. */
export function Looks({ c, write }: { c: Character; write: (text: string) => void }) {
  return (
    <label className="question">
      <span>{LOOKS}</span>
      <textarea rows={2} value={c.description ?? ''} onChange={e => write(e.target.value)} />
    </label>
  )
}
