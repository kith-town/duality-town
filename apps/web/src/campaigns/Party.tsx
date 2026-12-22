/**
 * A campaign's Party tab: its PCs (a Builder character, a seat at the live
 * table, or a name and a level), and the ways to add one.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import type { useCharacters } from '../builder/store'
import { ask } from '../lib/ask'
import { offerUndo, putBack } from '../lib/undo'
import { type Campaign, uid } from './campaign'
import { removeFromTable, useCampaignTable, usePlayers } from './LiveTable'
import { PartyCard } from './PartyCard'
import type { Pc } from './party'
import { href, updateCampaign } from './store'

export function Party({
  c,
  pcs,
  characters
}: {
  c: Campaign
  pcs: Pc[]
  characters: ReturnType<typeof useCharacters>
}) {
  const [name, setName] = useState('')
  const [failed, setFailed] = useState<string | null>(null)
  const [level, setLevel] = useState(c.partyLevel)
  const table = useCampaignTable(c)
  const players = usePlayers(c)
  const linked = new Set(c.party.map(m => m.characterId))
  const free = characters.filter(x => !linked.has(x.id))
  const set = (party: Campaign['party']) => updateCampaign(c.id, x => ({ ...x, party }))
  return (
    <>
      {pcs.length > 0 ? (
        <div className="party masonry">
          {pcs.map(p => {
            const seat = p.member.seat
            const remove = seat
              ? async () => {
                  const sure = await ask({
                    heading: `Remove ${p.name} from the campaign?`,
                    message:
                      'Their player leaves the campaign and needs a new invite to come back. The character stays theirs.',
                    confirmLabel: 'Remove'
                  })
                  if (!sure) return
                  setFailed(null)
                  removeFromTable(c, table, seat).catch(() => setFailed(p.name))
                }
              : () => {
                  const at = c.party.findIndex(m => m.id === p.member.id)
                  set(c.party.filter(m => m.id !== p.member.id))
                  offerUndo(`Removed ${p.name}`, () =>
                    updateCampaign(c.id, x => ({ ...x, party: putBack(x.party, p.member, at) }))
                  )
                }
            const label = seat ? `Remove ${p.name} from the campaign` : `Remove ${p.name}`
            if (p.character)
              return (
                <PartyCard
                  key={p.member.id}
                  c={p.character}
                  sheet={
                    p.member.seat ? href.pc(c.id, p.member.seat) : `/build/c/${p.character.id}/`
                  }
                  player={p.member.seat ? players.get(p.member.seat) : undefined}
                  action={
                    <Button native>
                      <button type="button" className="pcard-x" aria-label={label} onClick={remove}>
                        ×
                      </button>
                    </Button>
                  }
                />
              )
            return (
              <div key={p.member.id} className="pc-row">
                <span className="pc-level" title={`Level ${p.level}`}>
                  {p.level}
                </span>
                <span className="pc-name">
                  <b>{p.name}</b>
                  <small>
                    {p.member.seat && (
                      <span
                        className={`live-dot ${players.get(p.member.seat)?.online ? 'on' : ''}`}
                        title={players.get(p.member.seat)?.online ? 'On Duality.town now' : 'Away'}
                      />
                    )}
                    {p.member.seat ? 'Choosing a character' : p.line}
                  </small>
                </span>
                {!p.character && !p.member.seat && (
                  <input
                    className="pc-level-input"
                    type="number"
                    min={1}
                    max={10}
                    aria-label={`${p.name}'s level`}
                    value={p.member.level}
                    onChange={e =>
                      set(
                        c.party.map(m =>
                          m.id === p.member.id
                            ? {
                                ...m,
                                level: Math.max(1, Math.min(10, Number(e.target.value) || 1))
                              }
                            : m
                        )
                      )
                    }
                  />
                )}
                <Button native size="sm">
                  <button type="button" className="x" aria-label={label} onClick={remove}>
                    ×
                  </button>
                </Button>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="camp-none">
          No one in the party yet. Add characters from the Builder or by name, or invite your
          players.
        </p>
      )}
      {failed && (
        <p className="live-error" role="alert">
          {failed} was not removed. Try again.
        </p>
      )}
      <div className="party-tools">
        <div className="party-adds">
          {free.length > 0 && (
            <select
              className="party-link"
              value=""
              aria-label="Add a character from the Builder"
              onChange={e => {
                const ch = characters.find(x => x.id === e.target.value)
                if (ch)
                  set([...c.party, { id: uid(), name: ch.name, level: 1, characterId: ch.id }])
              }}
            >
              <option value="">Add a character from the Builder…</option>
              {free.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name || 'Unnamed'}
                </option>
              ))}
            </select>
          )}
          <form
            className="party-add"
            onSubmit={e => {
              e.preventDefault()
              if (!name.trim()) return
              set([...c.party, { id: uid(), name: name.trim(), level, characterId: null }])
              setName('')
            }}
          >
            <input
              value={name}
              placeholder="Add a PC by name"
              aria-label="PC name"
              onChange={e => setName(e.target.value)}
            />
            <input
              type="number"
              min={1}
              max={10}
              value={level}
              aria-label="Level"
              onChange={e => setLevel(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            />
            <Button native size="sm">
              <button type="submit" className="mini">
                Add
              </button>
            </Button>
          </form>
        </div>
      </div>
    </>
  )
}
