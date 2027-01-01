/**
 * A campaign's Party tab: its PCs (a Builder character, a seat at the live
 * table, or a name and a level), and the ways to add one.
 */

import { keepPlace } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { callName } from '../builder/callName'
import { Part } from '../builder/Part'
import type { useCharacters } from '../builder/store'
import { ask } from '../lib/ask'
import { newId } from '../lib/newId'
import { offerUndo, putBack } from '../lib/undo'
import { refreshTables, removeSeat } from '../table/tables'
import type { Campaign, PartyMember } from './campaign'
import { LevelParty, LevelPartyButton } from './LevelParty'
import { removeFromTable, useCampaignTable, usePlayers } from './LiveTable'
import { PartyCard } from './PartyCard'
import { counted, NO_CHARACTER, NOT_IN_YET } from './parts'
import type { Pc } from './party'
import { href, updateCampaign } from './store'

const asLevel = (said: string) => Math.max(1, Math.min(10, Number(said) || 1))

/** A PC's sheet as the GM opens it: their seat's in the campaign, or their own in the Builder. */
export const sheetOf = (p: Pc, c: Campaign): string | undefined =>
  p.character && (p.member.seat ? href.pc(c.id, p.member.seat) : `/build/c/${p.character.id}/`)

export function Party({
  c,
  pcs,
  characters
}: {
  c: Campaign
  pcs: Pc[]
  characters: ReturnType<typeof useCharacters>
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const table = useCampaignTable(c)
  const waiting = table?.waiting ?? []
  const players = usePlayers(c)
  const set = (change: (party: PartyMember[]) => PartyMember[]) =>
    updateCampaign(c.id, x => ({ ...x, party: change(x.party) }))

  const notRemoved = (name: string) => (e: Error) =>
    setFailed(`${name} was not removed. ${e.message}`)

  /** A player leaves their campaign, so that is asked first; a name is only written down here. */
  const remove = async (p: Pc, from: Element) => {
    const { seat } = p.member
    if (!seat) {
      const at = c.party.findIndex(m => m.id === p.member.id)
      keepPlace(from, '.x')
      set(party => party.filter(m => m.id !== p.member.id))
      offerUndo(`Removed ${p.name}`, () => set(party => putBack(party, p.member, at)))
      return
    }
    const sure = await ask({
      heading: `Remove ${p.name} from the campaign?`,
      message:
        'Their player leaves the campaign and needs a new invite to come back. The character stays theirs.',
      confirmLabel: 'Remove'
    })
    if (!sure) return
    setFailed(null)
    removeFromTable(c, table, seat, () => keepPlace(from, '.x')).catch(notRemoved(p.name))
  }
  /** One who has not signed in here yet has no seat, only a place on Kith.town. */
  const removeWaiting = async ({ person, name }: { person: string; name: string }) => {
    if (!table) return
    const sure = await ask({
      heading: `Remove ${name} from the campaign?`,
      message: 'They leave the campaign and need a new invite to come back.',
      confirmLabel: 'Remove'
    })
    if (!sure) return
    setFailed(null)
    await removeSeat(table.id, person).then(refreshTables, notRemoved(name))
  }

  return (
    <>
      <LevelParty c={c} />
      <Part
        name="Party"
        of={pcs.length > 0 && counted(pcs.length, 'PC')}
        act={<LevelPartyButton c={c} />}
      >
        {pcs.length > 0 ? (
          <div className="blocks">
            {pcs.map(p => {
              const player = p.member.seat ? players.get(p.member.seat) : undefined
              const x = (
                <Button native size="sm">
                  <button
                    type="button"
                    className="x"
                    aria-label={`Remove ${p.name}${p.member.seat ? ' from the campaign' : ''}`}
                    onClick={e => void remove(p, e.currentTarget)}
                  >
                    ×
                  </button>
                </Button>
              )
              return p.character ? (
                <PartyCard
                  key={p.member.id}
                  c={p.character}
                  {...(player ? { player } : {})}
                  sheet={sheetOf(p, c)}
                  action={x}
                />
              ) : (
                <article key={p.member.id} className="blk">
                  <header className="blk-head">
                    <h3>{player ? NO_CHARACTER : p.name}</h3>
                    {x}
                  </header>
                  {player ? (
                    <p className="says">{player.name}</p>
                  ) : p.member.seat ? (
                    <p className="says">Level {p.level}</p>
                  ) : (
                    <label className="pc-level">
                      Level
                      <input
                        type="number"
                        min={1}
                        max={10}
                        aria-label={`${p.name}'s level`}
                        value={p.member.level}
                        onChange={e => {
                          const level = asLevel(e.target.value)
                          set(party => party.map(m => (m.id === p.member.id ? { ...m, level } : m)))
                        }}
                      />
                    </label>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <>
            <p className="says">
              No characters yet. Invite your players, or add characters yourself.
            </p>
            <label className="pc-level">
              Party level
              <input
                type="number"
                min={1}
                max={10}
                value={c.partyLevel}
                onChange={e => {
                  const partyLevel = asLevel(e.target.value)
                  updateCampaign(c.id, x => ({ ...x, partyLevel }))
                }}
              />
            </label>
          </>
        )}
        {waiting.length > 0 && (
          <div className="blocks">
            {waiting.map(p => (
              <article key={p.person} className="blk">
                <header className="blk-head">
                  <h3>{NO_CHARACTER}</h3>
                  <Button native size="sm">
                    <button
                      type="button"
                      className="x"
                      aria-label={`Remove ${p.name} from the campaign`}
                      onClick={() => void removeWaiting(p)}
                    >
                      ×
                    </button>
                  </Button>
                </header>
                <p className="says">{p.name}</p>
                <p className="says">{NOT_IN_YET}</p>
              </article>
            ))}
          </div>
        )}
        {failed && (
          <p className="live-error" role="alert">
            {failed}
          </p>
        )}
      </Part>
      <Add c={c} characters={characters} set={set} />
    </>
  )
}

/** A character made in the Builder in this browser, or a name and a level. */
function Add({
  c,
  characters,
  set
}: {
  c: Campaign
  characters: ReturnType<typeof useCharacters>
  set: (change: (party: PartyMember[]) => PartyMember[]) => void
}) {
  const [name, setName] = useState('')
  const [level, setLevel] = useState(c.partyLevel)
  const linked = new Set(c.party.map(m => m.characterId))
  const free = characters.filter(x => !linked.has(x.id))
  return (
    <Part name="Add a PC">
      <div className="fields">
        {free.length > 0 && (
          <label>
            From the Builder
            <select
              value=""
              aria-label="Add a character from the Builder"
              onChange={e => {
                const ch = characters.find(x => x.id === e.target.value)
                if (ch)
                  set(party => [
                    ...party,
                    { id: newId(), name: ch.name, level: 1, characterId: ch.id }
                  ])
              }}
            >
              <option value="">Choose a character…</option>
              {free.map(x => (
                <option key={x.id} value={x.id}>
                  {callName(x)}
                </option>
              ))}
            </select>
          </label>
        )}
        <form
          className="pc-add"
          onSubmit={e => {
            e.preventDefault()
            if (!name.trim()) return
            set(party => [...party, { id: newId(), name: name.trim(), level, characterId: null }])
            setName('')
          }}
        >
          <label>
            By name
            <input
              value={name}
              placeholder="Name"
              aria-label="PC name"
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            Level
            <input
              type="number"
              min={1}
              max={10}
              value={level}
              onChange={e => setLevel(asLevel(e.target.value))}
            />
          </label>
          <Button native size="sm">
            <button type="submit" className="mini">
              Add
            </button>
          </Button>
        </form>
      </div>
    </Part>
  )
}
