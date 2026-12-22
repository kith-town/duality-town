/**
 * A campaign's own lists the GM keeps: countdowns (also on the run screen),
 * the session log and the NPCs.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { MAX_NAME } from '../table/protocol'
import { type Campaign, type Npc, newCountdown, type Session, uid } from './campaign'
import type { CountdownKind } from './encounter'
import { CountdownRow } from './parts'
import { updateCampaign } from './store'

export function Countdowns({ c, compact }: { c: Campaign; compact?: boolean }) {
  const [name, setName] = useState('')
  const [start, setStart] = useState(4)
  const [kind, setKind] = useState<CountdownKind>('standard')
  const [loop, setLoop] = useState(false)
  const set = (countdowns: Campaign['countdowns']) =>
    updateCampaign(c.id, x => ({ ...x, countdowns }))
  return (
    <div className="countdowns">
      {c.countdowns.map(cd => (
        <CountdownRow
          key={cd.id}
          c={cd}
          onChange={n => set(c.countdowns.map(x => (x.id === cd.id ? n : x)))}
          onRemove={compact ? undefined : () => set(c.countdowns.filter(x => x.id !== cd.id))}
        />
      ))}
      <form
        className="cd-add"
        onSubmit={e => {
          e.preventDefault()
          if (!name.trim()) return
          set([...c.countdowns, { ...newCountdown(name.trim(), start, kind), loop }])
          setName('')
        }}
      >
        <input
          value={name}
          maxLength={MAX_NAME}
          placeholder="New countdown"
          aria-label="Countdown name"
          onChange={e => setName(e.target.value)}
        />
        <input
          type="number"
          min={1}
          max={12}
          value={start}
          aria-label="Starting value"
          onChange={e => setStart(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
        />
        <select
          value={kind}
          aria-label="Kind"
          onChange={e => setKind(e.target.value as CountdownKind)}
        >
          <option value="standard">Standard</option>
          <option value="progress">Progress</option>
          <option value="consequence">Consequence</option>
          <option value="long-term">Long-term</option>
        </select>
        <label className="cd-loop">
          <input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)} />
          Loop
        </label>
        <Button native size="sm">
          <button type="submit" className="mini">
            Add
          </button>
        </Button>
      </form>
    </div>
  )
}

export function Sessions({ c }: { c: Campaign }) {
  const sorted = [...c.sessions].sort((a, b) => b.number - a.number)
  const set = (sessions: Session[]) => updateCampaign(c.id, x => ({ ...x, sessions }))
  const edit = (id: string, p: Partial<Session>) =>
    set(c.sessions.map(s => (s.id === id ? { ...s, ...p } : s)))
  const add = () =>
    set([
      ...c.sessions,
      {
        id: uid(),
        number: (sorted[0]?.number ?? 0) + 1,
        date: new Date().toISOString().slice(0, 10),
        title: '',
        notes: ''
      }
    ])
  return (
    <div className="sessions">
      <Button native>
        <button type="button" className="camp-empty" onClick={add}>
          Log session {(sorted[0]?.number ?? 0) + 1}
        </button>
      </Button>
      {sorted.map(s => (
        <div key={s.id} className="session">
          <div className="session-top">
            <span className="session-num">{s.number}</span>
            <input
              className="session-title"
              value={s.title}
              placeholder="What happened"
              aria-label={`Session ${s.number} title`}
              onChange={e => edit(s.id, { title: e.target.value })}
            />
            <input
              type="date"
              value={s.date}
              aria-label={`Session ${s.number} date`}
              onChange={e => edit(s.id, { date: e.target.value })}
            />
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Delete session ${s.number}`}
                onClick={() => set(c.sessions.filter(x => x.id !== s.id))}
              >
                ×
              </button>
            </Button>
          </div>
          <textarea
            value={s.notes}
            placeholder="Recap, loot, Fear at the end"
            aria-label={`Session ${s.number} notes`}
            onChange={e => edit(s.id, { notes: e.target.value })}
          />
        </div>
      ))}
    </div>
  )
}

export function Npcs({ c }: { c: Campaign }) {
  const set = (npcs: Npc[]) => updateCampaign(c.id, x => ({ ...x, npcs }))
  const edit = (id: string, p: Partial<Npc>) =>
    set(c.npcs.map(n => (n.id === id ? { ...n, ...p } : n)))
  return (
    <div className="npcs">
      {c.npcs.map(n => (
        <div key={n.id} className="npc">
          <div className="npc-top">
            <input
              className="npc-name"
              value={n.name}
              placeholder="Name"
              aria-label="NPC name"
              onChange={e => edit(n.id, { name: e.target.value })}
            />
            <label className="npc-diff" title="Difficulty, if the PCs might roll against them">
              <small>Diff</small>
              <input
                type="number"
                min={1}
                max={30}
                value={n.difficulty ?? ''}
                onChange={e =>
                  edit(n.id, { difficulty: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Remove ${n.name || 'NPC'}`}
                onClick={() => set(c.npcs.filter(x => x.id !== n.id))}
              >
                ×
              </button>
            </Button>
          </div>
          <label className="npc-f">
            <small>Description</small>
            <input
              value={n.description}
              placeholder="Who they are, at a glance"
              onChange={e => edit(n.id, { description: e.target.value })}
            />
          </label>
          <label className="npc-f">
            <small>Motive</small>
            <input
              value={n.motive}
              placeholder="What they want"
              onChange={e => edit(n.id, { motive: e.target.value })}
            />
          </label>
        </div>
      ))}
      <Button native>
        <button
          type="button"
          className="camp-empty"
          onClick={() =>
            set([...c.npcs, { id: uid(), name: '', description: '', motive: '', difficulty: null }])
          }
          title="An NPC needs a name, description and motive (SRD p.91)"
        >
          Add an NPC
        </button>
      </Button>
    </div>
  )
}
