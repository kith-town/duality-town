/**
 * The Projects card on the sheet: long-term projects with their countdowns
 * (`projects.ts`). The player starts one with the GM's approval, ticks it by
 * hand, or works on it in a long rest (`Rest.tsx`).
 */
import { useState } from 'react'
import type { Play } from './character'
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
  withTicked,
} from './projects'
import { newId } from './store'

/** A project's countdown as boxes: filled ones are progress made. Press one to tick to it. */
type Boxed = Pick<Project, 'name' | 'start' | 'value'>

export function ProjectBoxes<P extends Boxed>({ p, set }: { p: P; set?: (p: P) => void }) {
  const done = ticked(p)
  const label = `${p.name}: ${done} of ${p.start} ticked`
  const boxes = Array.from({ length: p.start }, (_, i) => i)
  if (!set)
    return (
      <span className="proj-boxes" role="img" aria-label={label}>
        {boxes.map((i) => (
          <i key={i} className={i < done ? 'on' : ''} />
        ))}
      </span>
    )
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a row
    <span className="proj-boxes" role="group" aria-label={label}>
      {boxes.map((i) => (
        <button
          key={i}
          type="button"
          className="proj-box"
          aria-pressed={i < done}
          aria-label={`${p.name}, tick ${i + 1}`}
          onClick={() => set(withTicked(p, i + 1 === done ? i : i + 1))}
        >
          <i className={i < done ? 'on' : ''} />
        </button>
      ))}
    </span>
  )
}

export function Projects({
  list,
  play,
  readOnly,
}: {
  list: Project[]
  /** Marks the sheet, as one step Undo can take back. */
  play: (patch: Partial<Play>) => void
  readOnly: boolean
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const put = (next: Project[]) => play({ projects: next })
  const set = (p: Project) => put(list.map((x) => (x.id === p.id ? p : x)))
  return (
    <section className="box ecard proj-card" data-kind="gear" aria-label="Projects">
      <div className="box-label">
        <span>Projects</span>
        <span className="strip-src">SRD p.52</span>
      </div>
      <div className="ecard-body">
        {list.length === 0 && (
          <p className="proj-hint">
            {readOnly
              ? 'No projects yet.'
              : 'With the GM’s approval, pursue a long-term project, such as deciphering an ancient text or crafting a new weapon. The GM sets its countdown; work on it as a downtime move in a long rest.'}
          </p>
        )}
        {list.length > 0 && (
          <ul className="proj-list">
            {list.map((p) =>
              editing === p.id ? (
                <li key={p.id} className="proj editing">
                  <ProjectForm
                    start={p}
                    submit="Save"
                    onSubmit={(next) => {
                      set(next)
                      setEditing(null)
                    }}
                    onCancel={() => setEditing(null)}
                    onRemove={() => {
                      put(list.filter((x) => x.id !== p.id))
                      setEditing(null)
                    }}
                  />
                </li>
              ) : (
                <li key={p.id} className={`proj${isDone(p) ? ' done' : ''}`}>
                  <span className="proj-num" title={leftText(p)}>
                    {isDone(p) ? '✓' : p.value}
                  </span>
                  <button
                    type="button"
                    className="inv-item proj-name"
                    aria-label={`Edit ${p.name}`}
                    onClick={() => setEditing(p.id)}
                  >
                    <b className="inv-name">{p.name}</b>
                    <small>
                      {leftText(p)} · {modeText(p)}
                    </small>
                    {p.note && <span className="inv-note">{p.note}</span>}
                  </button>
                  <ProjectBoxes p={p} set={readOnly ? undefined : set} />
                </li>
              ),
            )}
          </ul>
        )}
        {!readOnly && editing === null && list.length < MAX_PROJECTS && (
          <ProjectForm submit="Start" onSubmit={(p) => put([...list, p])} />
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
  onRemove,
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
  const ok = name.trim() !== ''
  const go = () => {
    if (!ok) return
    const done = start ? ticked(start) : 0
    onSubmit(
      project({
        id: start?.id ?? newId(),
        name,
        note,
        start: size,
        value: Math.max(0, size - done),
        roll,
      }),
    )
    if (!start) {
      setName('')
      setNote('')
      setSize(4)
      setRoll(false)
    }
  }
  return (
    <form
      className="inv-add proj-form"
      aria-label={start ? `Edit ${start.name}` : 'Start a project'}
      onSubmit={(e) => {
        e.preventDefault()
        go()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onCancel) onCancel()
      }}
    >
      <div className="inv-row">
        <input
          className="inv-in"
          value={name}
          placeholder={start ? 'Name' : 'Start a project'}
          aria-label={start ? 'Project name' : 'New project'}
          maxLength={MAX_PROJECT_NAME}
          // biome-ignore lint/a11y/noAutofocus: the player just asked to edit this project
          autoFocus={!!start}
          onChange={(e) => setName(e.target.value)}
        />
        {!start && (
          <button type="submit" className="mini" disabled={!ok}>
            {submit}
          </button>
        )}
      </div>
      {(start || ok) && (
        <>
          <div className="inv-row">
            <span className="inv-count" title="The countdown the GM sets">
              <span className="stat-label">Countdown</span>
              <button
                type="button"
                aria-label="Shorter countdown"
                disabled={size <= 1}
                onClick={() => setSize((n) => Math.max(1, n - 1))}
              >
                −
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_START}
                value={size}
                aria-label="Countdown"
                onChange={(e) =>
                  setSize(Math.min(MAX_START, Math.max(1, Number(e.target.value) || 1)))
                }
              />
              <button
                type="button"
                aria-label="Longer countdown"
                disabled={size >= MAX_START}
                onClick={() => setSize((n) => Math.min(MAX_START, n + 1))}
              >
                +
              </button>
            </span>
            <button
              type="button"
              className="facet"
              aria-pressed={roll}
              title="The GM chooses: each time you work on it, it advances by 1, or you make an action roll"
              onClick={() => setRoll(!roll)}
            >
              Action roll to advance
            </button>
          </div>
          <div className="inv-row">
            <input
              className="inv-in"
              value={note}
              placeholder="Note (optional)"
              aria-label="Note"
              maxLength={MAX_PROJECT_NOTE}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </>
      )}
      {start && (
        <div className="inv-row inv-actions">
          {onRemove && (
            <button type="button" className="mini inv-remove" onClick={onRemove}>
              Remove
            </button>
          )}
          {onCancel && (
            <button type="button" className="mini" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className="mini" disabled={!ok}>
            {submit}
          </button>
        </div>
      )}
    </form>
  )
}
