/**
 * "Level up the party", on the GM's Party tab: every player's sheet then offers them their Level
 * up, and until all of them have taken it, who has and who hasn't.
 */
import { Button } from 'kithtown/ui/react/button'
import { callName } from '../builder/callName'
import { Part } from '../builder/Part'
import { seatCharacters } from '../builder/party'
import { levelIn, levelOwed, raised } from '../table/levelUp'
import { sendTo, useTable } from '../table/socket'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'
import { href } from './store'

/** The party's table, and who in it was given a level, with the one they still owe. */
function useLevelUp(c: Campaign) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const chars = seatCharacters(table?.seats)
  // From what the room holds, as it counts them: a character this page can't read counts there too.
  const given = (table?.seats ?? []).flatMap(s => {
    const at = levelIn(s.character)
    if (!at || table?.levelUp?.[at.id] === undefined) return []
    const character = chars.get(s.accountId)
    return [
      {
        player: s.accountId,
        name: character ? callName(character) : s.name,
        level: at.level,
        owed: levelOwed(table.levelUp, s.character)
      }
    ]
  })
  return {
    id: info?.id,
    live: status === 'live',
    given: given.some(x => x.owed !== null) ? given : [],
    can: raised((table?.seats ?? []).map(s => s.character)) !== null
  }
}

/** The button, where there is somebody to level up and nobody still to take the last one. */
export function LevelPartyButton({ c }: { c: Campaign }) {
  const { id, live, given, can } = useLevelUp(c)
  if (!id || !can || given.length > 0) return null
  return (
    <Button native size="sm">
      <button
        type="button"
        className="mini"
        disabled={!live}
        onClick={() => sendTo(id, { type: 'level-up' })}
      >
        Level up the party
      </button>
    </Button>
  )
}

/** Who has leveled up, while somebody hasn't. */
export function LevelParty({ c }: { c: Campaign }) {
  const { id, live, given } = useLevelUp(c)
  if (!id || given.length === 0) return null
  return (
    <Part
      name="Leveling up"
      of={`${given.filter(x => x.owed === null).length}/${given.length} done`}
      act={
        <button
          type="button"
          className="lnk"
          disabled={!live}
          onClick={() => sendTo(id, { type: 'level-up', off: true })}
        >
          Cancel
        </button>
      }
    >
      <ul className="offers">
        {given.map(({ player, name, level, owed }) => (
          <li key={player}>
            <span>
              <a className="name" href={href.pc(c.id, player)}>
                {name}
              </a>
              <small>{owed === null ? `Level ${level}, done` : `Not yet level ${owed}`}</small>
            </span>
          </li>
        ))}
      </ul>
    </Part>
  )
}
