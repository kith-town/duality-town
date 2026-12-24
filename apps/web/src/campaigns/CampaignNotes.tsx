/** What a GM writes about a campaign: its session log, its NPCs and their notes. Only they see it. */

import { Button } from 'kithtown/ui/react/button'
import { Part } from '../builder/Part'
import { keepPlace } from '../lib/focus'
import { localDay } from '../lib/localDay'
import { offerUndo, putBack } from '../lib/undo'
import { type Campaign, type Npc, type Session, uid } from './campaign'
import { InPlace } from './parts'
import { updateCampaign } from './store'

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
        id: uid(),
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
      {sorted.map(s => (
        <article key={s.id} className="blk" aria-label={`Session ${s.number}`}>
          <header className="blk-head">
            <b className="num">{s.number}</b>
            <InPlace
              label={`Session ${s.number} title`}
              value={s.title}
              placeholder="What happened"
              onChange={title => edit(s.id, { title })}
            />
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Delete session ${s.number}`}
                onClick={e => {
                  keepPlace(e.currentTarget, '.x')
                  takeOff(c, 'sessions', s.id, `Deleted session ${s.number}`)
                }}
              >
                ×
              </button>
            </Button>
          </header>
          <input
            type="date"
            value={s.date}
            aria-label={`Session ${s.number} date`}
            onChange={e => edit(s.id, { date: e.target.value })}
          />
          <textarea
            value={s.notes}
            rows={2}
            placeholder="Recap, loot, Fear at the end"
            aria-label={`Session ${s.number} notes`}
            onChange={e => edit(s.id, { notes: e.target.value })}
          />
        </article>
      ))}
    </Part>
  )
}

export function Notes({ c }: { c: Campaign }) {
  return (
    <Part name="Notes" of={PRIVATE}>
      <textarea
        className="notes"
        value={c.notes}
        placeholder="Threads, secrets, names to remember"
        aria-label="Campaign notes"
        onChange={e => updateCampaign(c.id, x => ({ ...x, notes: e.target.value }))}
      />
    </Part>
  )
}

export function Npcs({ c }: { c: Campaign }) {
  const set = (npcs: Npc[]) => updateCampaign(c.id, x => ({ ...x, npcs }))
  const edit = (id: string, p: Partial<Npc>) =>
    set(c.npcs.map(n => (n.id === id ? { ...n, ...p } : n)))
  return (
    <Part name="NPCs" of={PRIVATE}>
      {c.npcs.length === 0 && (
        <p className="says">
          An NPC needs a name, a description and a motive, and a Difficulty if the PCs might roll
          against them.
        </p>
      )}
      {c.npcs.map(n => (
        <article key={n.id} className="blk" aria-label={n.name || 'An NPC'}>
          <header className="blk-head">
            <InPlace
              label="NPC name"
              value={n.name}
              placeholder="Name"
              onChange={name => edit(n.id, { name })}
            />
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Delete ${n.name || 'this NPC'}`}
                onClick={e => {
                  keepPlace(e.currentTarget, '.x')
                  takeOff(c, 'npcs', n.id, `Deleted ${n.name || 'the NPC'}`)
                }}
              >
                ×
              </button>
            </Button>
          </header>
          <div className="fields">
            <label className="wide">
              Description
              <textarea
                rows={1}
                value={n.description}
                placeholder="Who they are, at a glance"
                onChange={e => edit(n.id, { description: e.target.value })}
              />
            </label>
            <label>
              Motive
              <textarea
                rows={1}
                value={n.motive}
                placeholder="What they want"
                onChange={e => edit(n.id, { motive: e.target.value })}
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
                onChange={e =>
                  edit(n.id, { difficulty: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
          </div>
        </article>
      ))}
      <Button native>
        <button
          type="button"
          className="btn ghost"
          onClick={() =>
            set([...c.npcs, { id: uid(), name: '', description: '', motive: '', difficulty: null }])
          }
        >
          Add an NPC
        </button>
      </Button>
    </Part>
  )
}
