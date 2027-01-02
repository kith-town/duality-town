/**
 * The Projects card on the sheet: long-term projects with their countdowns
 * (`projects.ts`). The player starts one with the GM's approval, ticks it by
 * hand, or works on it in a long rest (`Rest.tsx`).
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { newId } from '../lib/newId'
import type { Play } from './character'
import { Note } from './Note'
import { Count, NoteIn, OwnForm } from './OwnForm'
import {
  isDone,
  leftText,
  MAX_PROJECT_NAME,
  MAX_PROJECT_NOTE,
  MAX_PROJECTS,
  MAX_START,
  modeText,
  type Project,
  project,
  ticked,
  withTicked
} from './projects'

/** A project's countdown as boxes: filled ones are progress made. Press one to tick to it. */
type Boxed = Pick<Project, 'name' | 'start' | 'value'>

export function ProjectBoxes<P extends Boxed>({ p, set }: { p: P; set?: (p: P) => void }) {
  const done = ticked(p)
  const label = `${p.name}: ${done} of ${p.start} ticked`
  const boxes = Array.from({ length: p.start }, (_, i) => i)
  if (!set)
    return (
      <span className="proj-boxes" role="img" aria-label={label}>
        {boxes.map(i => (
          <i key={i} className={i < done ? 'on' : ''} />
        ))}
      </span>
    )
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a row
    <span className="proj-boxes" role="group" aria-label={label}>
      {boxes.map(i => (
        <Button native key={i}>
          <button
            type="button"
            className="proj-box"
            aria-pressed={i < done}
            aria-label={`${p.name}, tick ${i + 1}`}
            onClick={() => set(withTicked(p, i + 1 === done ? i : i + 1))}
          >
            <i className={i < done ? 'on' : ''} />
          </button>
        </Button>
      ))}
    </span>
  )
}

export function Projects({
  list,
  play,
  readOnly
}: {
  list: Project[]
  /** Marks the sheet, as one step Undo can take back. */
  play: (patch: Partial<Play>) => void
  readOnly: boolean
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const put = (next: Project[]) => play({ projects: next })
  const set = (p: Project) => put(list.map(x => (x.id === p.id ? p : x)))
  return (
    <section className="tale proj-card" aria-label="Projects">
      <div className="part-head">
        <Note
          as="h2"
          title="Projects"
          text="With GM approval, a PC may pursue a long-term project, such as deciphering an ancient text or crafting a new weapon."
          page={52}
          href="/rules/downtime/"
        >
          Projects
        </Note>
      </div>
      <div>
        {list.length === 0 && readOnly && <p className="says">No projects yet.</p>}
        {list.length > 0 && (
          <ul className="proj-list">
            {list.map(p =>
              editing === p.id ? (
                <li key={p.id} className="proj editing">
                  <ProjectForm
                    start={p}
                    submit="Save"
                    onSubmit={next => {
                      set(next)
                      setEditing(null)
                    }}
                    onCancel={() => setEditing(null)}
                    onRemove={() => {
                      put(list.filter(x => x.id !== p.id))
                      setEditing(null)
                    }}
                  />
                </li>
              ) : (
                <li key={p.id} className={`proj${isDone(p) ? ' done' : ''}`}>
                  <span className="proj-num" title={leftText(p)}>
                    {isDone(p) ? '✓' : p.value}
                  </span>
                  <Button native>
                    <button
                      type="button"
                      className="inv-item proj-name"
                      aria-label={`Edit ${p.name}`}
                      onClick={() => setEditing(p.id)}
                    >
                      <b className="inv-name">{p.name}</b>
                      <small>{isDone(p) ? leftText(p) : `${leftText(p)}. ${modeText(p)}.`}</small>
                      {p.note && <span className="inv-note">{p.note}</span>}
                    </button>
                  </Button>
                  <ProjectBoxes p={p} set={readOnly ? undefined : set} />
                </li>
              )
            )}
          </ul>
        )}
        {!readOnly && editing === null && list.length < MAX_PROJECTS && (
          <ProjectForm submit="Start" onSubmit={p => put([...list, p])} />
        )}
      </div>
    </section>
  )
}

/** Name, note, countdown and how it advances, for a project new or going. */
function ProjectForm({
  start,
  submit,
  onSubmit,
  onCancel,
  onRemove
}: {
  start?: Project
  submit: string
  onSubmit: (p: Project) => void
  onCancel?: () => void
  onRemove?: () => void
}) {
  const [name, setName] = useState(start?.name ?? '')
  const [note, setNote] = useState(start?.note ?? '')
  const [size, setSize] = useState(start?.start ?? 4)
  const [roll, setRoll] = useState(start?.roll ?? false)
  const go = () => {
    const done = start ? ticked(start) : 0
    onSubmit(
      project({
        id: start?.id ?? newId(),
        name,
        note,
        start: size,
        value: Math.max(0, size - done),
        roll
      })
    )
    if (start) return
    setName('')
    setNote('')
    setSize(4)
    setRoll(false)
  }
  return (
    <OwnForm
      className="inv-add proj-form"
      label={start ? `Edit ${start.name}` : 'Start a project'}
      name={name}
      setName={setName}
      nameLabel={start ? 'Project name' : 'New project'}
      newLabel="Start a project"
      maxName={MAX_PROJECT_NAME}
      submit={submit}
      editing={!!start}
      onSubmit={go}
      onCancel={onCancel}
      onRemove={onRemove}
    >
      <div className="inv-row">
        <Count
          value={size}
          set={setSize}
          max={MAX_START}
          label="Countdown"
          fewer="Shorter countdown"
          more="Longer countdown"
          title="The first time they start a new project, assign it a countdown."
        >
          <span className="says">Countdown</span>
        </Count>
        <Button native>
          <button
            type="button"
            className="facet"
            aria-pressed={roll}
            title="Each time a PC makes the Work on a Project move, they either advance their project’s countdown automatically or make an action roll to advance it (GM’s choice)."
            onClick={() => setRoll(!roll)}
          >
            Action roll to advance
          </button>
        </Button>
      </div>
      <div className="inv-row">
        <NoteIn value={note} set={setNote} max={MAX_PROJECT_NOTE} />
      </div>
    </OwnForm>
  )
}
