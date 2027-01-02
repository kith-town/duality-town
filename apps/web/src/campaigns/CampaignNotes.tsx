/** What a GM writes about a campaign: its session log, its NPCs and their notes. Only they see it. */

import { localDay, readerDay } from 'kithtown'
import { keepPlace } from 'kithtown/ui/focus'
import { useState } from 'react'
import { Part } from '../builder/Part'
import { newId } from '../lib/newId'
import { offerUndo, putBack } from '../lib/undo'
import type { Campaign, Npc, Session } from './campaign'
import { updateCampaign } from './store'
import { useEdit } from './useEdit'
import { useNpcToWiki } from './Wiki'

const PRIVATE = 'only you see these'

/** Take an entry off one of the campaign's lists, with a way back. */
export function takeOff(
  c: Campaign,
  key: 'countdowns' | 'sessions' | 'npcs',
  id: string,
  said: string
) {
  const at = c[key].findIndex(x => x.id === id)
  const item = c[key][at]
  if (!item) return
  updateCampaign(c.id, x => ({ ...x, [key]: x[key].filter(y => y.id !== id) }))
  offerUndo(said, () =>
    updateCampaign(c.id, x => ({ ...x, [key]: putBack<{ id: string }>(x[key], item, at) }))
  )
}

/** At the foot of an entry: what opens its fields, and what takes it away. */
function Foot({
  name,
  edit,
  opener,
  toWiki,
  onDelete
}: {
  name: string
  /** Not while its fields are open. */
  edit?: (() => void) | false
  opener?: ReturnType<typeof useEdit>['opener']
  toWiki?: (() => void) | false | undefined
  onDelete: () => void
}) {
  return (
    <footer className="blk-foot">
      {edit && (
        <button ref={opener} type="button" className="lnk whole" onClick={edit}>
          Edit<span className="sr-only"> {name}</span>
        </button>
      )}
      {toWiki && (
        <button type="button" className="lnk whole" onClick={toWiki}>
          <span>
            Add<span className="sr-only"> {name}</span> to wiki
          </span>
        </button>
      )}
      <button
        type="button"
        className="lnk del at-end"
        onClick={e => {
          keepPlace(e.currentTarget, 'button.lnk')
          onDelete()
        }}
      >
        Delete<span className="sr-only"> {name}</span>
      </button>
    </footer>
  )
}

/** The session's day in the reader's order; nothing while a date is half typed (a year of five digits). */
const dayOf = (date: string) => {
  try {
    return readerDay(date)
  } catch {
    return ''
  }
}

export function Sessions({ c }: { c: Campaign }) {
  const sorted = [...c.sessions].sort((a, b) => b.number - a.number)
  const next = (sorted[0]?.number ?? 0) + 1
  const set = (sessions: Session[]) => updateCampaign(c.id, x => ({ ...x, sessions }))
  const edit = (id: string, p: Partial<Session>) =>
    set(c.sessions.map(s => (s.id === id ? { ...s, ...p } : s)))
  const add = () =>
    set([
      ...c.sessions,
      {
        id: newId(),
        number: next,
        date: localDay(),
        title: '',
        notes: ''
      }
    ])
  return (
    <Part
      name="Sessions"
      of={PRIVATE}
      act={
        <button type="button" className="lnk" onClick={add}>
          Log session {next}
        </button>
      }
    >
      {sorted.length === 0 && (
        <p className="says">
          Starting a session logs it here with today’s date, once your players have joined.
        </p>
      )}
      {sorted.map((s, i) => (
        <SessionEntry
          key={s.id}
          s={s}
          latest={i === 0}
          edit={p => edit(s.id, p)}
          onDelete={() => takeOff(c, 'sessions', s.id, `Deleted session ${s.number}`)}
        />
      ))}
    </Part>
  )
}

/** A session: the latest is open to write in, an older one is words until it is pressed. */
function SessionEntry({
  s,
  latest,
  edit,
  onDelete
}: {
  s: Session
  latest: boolean
  edit: (p: Partial<Session>) => void
  onDelete: () => void
}) {
  const { editing, open, box, opener } = useEdit<HTMLElement>()
  const what = `Session ${s.number}`
  const day = dayOf(s.date)
  return (
    <article className="blk entry" aria-label={what} ref={box}>
      {latest || editing ? (
        <>
          <h3>{what}</h3>
          <div className="fields">
            <label className="wide">
              Title
              <input
                value={s.title}
                placeholder="What happened"
                aria-label={`${what} title`}
                onChange={e => edit({ title: e.target.value })}
              />
            </label>
            <label>
              Date
              <input
                type="date"
                value={s.date}
                aria-label={`${what} date`}
                onChange={e => edit({ date: e.target.value })}
              />
            </label>
            <label className="wide">
              Notes
              <textarea
                value={s.notes}
                rows={2}
                aria-label={`${what} notes`}
                onChange={e => edit({ notes: e.target.value })}
              />
            </label>
          </div>
        </>
      ) : (
        <>
          <header className="blk-head">
            <h3>{s.title.trim() ? `${s.number}. ${s.title}` : what}</h3>
            {day && <span className="from">{day}</span>}
          </header>
          {s.notes.trim() && <p className="written">{s.notes}</p>}
        </>
      )}
      <Foot
        name={what.toLowerCase()}
        edit={!latest && !editing && open}
        opener={opener}
        onDelete={onDelete}
      />
    </article>
  )
}

export function Notes({ c }: { c: Campaign }) {
  return (
    <Part name="Notes" of={PRIVATE}>
      <textarea
        className="notes"
        value={c.notes}
        placeholder="Notes"
        aria-label="Campaign notes"
        onChange={e => updateCampaign(c.id, x => ({ ...x, notes: e.target.value }))}
      />
    </Part>
  )
}

export function Npcs({ c }: { c: Campaign }) {
  /** The one just added, which opens to be written. */
  const [added, setAdded] = useState<string | null>(null)
  const toWiki = useNpcToWiki(c)
  const set = (npcs: Npc[]) => updateCampaign(c.id, x => ({ ...x, npcs }))
  const edit = (id: string, p: Partial<Npc>) =>
    set(c.npcs.map(n => (n.id === id ? { ...n, ...p } : n)))
  const add = () => {
    const id = newId()
    setAdded(id)
    set([...c.npcs, { id, name: '', description: '', motive: '', difficulty: null }])
  }
  return (
    <Part
      name="NPCs"
      of={PRIVATE}
      act={
        <button type="button" className="lnk" onClick={add}>
          New NPC
        </button>
      }
    >
      {c.npcs.length === 0 && (
        <p className="says">
          The only essential elements for a NPC are their name, description, and motive. If it’s
          likely that the PCs will roll actions against them, give them a Difficulty.
        </p>
      )}
      {c.npcs.map(n => (
        <NpcEntry
          key={n.id}
          n={n}
          start={n.id === added}
          edit={p => edit(n.id, p)}
          toWiki={n.name.trim() && toWiki ? () => toWiki(n) : undefined}
          onDelete={() => takeOff(c, 'npcs', n.id, `Deleted ${n.name || 'the NPC'}`)}
        />
      ))}
    </Part>
  )
}

/** An NPC: words until it is pressed, then the fields that write them. */
function NpcEntry({
  n,
  start,
  edit,
  toWiki,
  onDelete
}: {
  n: Npc
  start: boolean
  edit: (p: Partial<Npc>) => void
  toWiki: (() => void) | undefined
  onDelete: () => void
}) {
  const { editing, open, box, opener } = useEdit<HTMLElement>({ start })
  const name = n.name.trim() || 'Unnamed NPC'
  return (
    <article className="blk entry" aria-label={name} ref={box}>
      {editing ? (
        <div className="fields">
          <label className="wide">
            Name
            <input
              value={n.name}
              aria-label="NPC name"
              onChange={e => edit({ name: e.target.value })}
            />
          </label>
          <label className="wide">
            Description
            <textarea
              rows={1}
              value={n.description}
              placeholder="Description"
              onChange={e => edit({ description: e.target.value })}
            />
          </label>
          <label className="wide">
            Wants
            <textarea
              rows={1}
              value={n.motive}
              placeholder="Motive"
              onChange={e => edit({ motive: e.target.value })}
            />
          </label>
          <label>
            Difficulty
            <input
              type="number"
              min={1}
              max={30}
              value={n.difficulty ?? ''}
              placeholder="None"
              onChange={e => edit({ difficulty: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
        </div>
      ) : (
        <>
          <header className="blk-head">
            <h3>{name}</h3>
            {n.difficulty !== null && <span className="from">Difficulty {n.difficulty}</span>}
          </header>
          {n.description.trim() && <p className="written">{n.description}</p>}
          {n.motive.trim() && <p className="written says">Wants: {n.motive}</p>}
        </>
      )}
      <Foot
        name={name}
        edit={!editing && open}
        opener={opener}
        toWiki={!editing && toWiki}
        onDelete={onDelete}
      />
    </article>
  )
}
