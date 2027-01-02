/**
 * A campaign's page for its GM (`/campaigns/g/<id>/` and its tabs), in the frame its players have
 * too (`CampaignFrame.tsx`). On the dark half Fear, the rests that give it and the countdowns are the
 * GM's to press. Overview is what a session needs: the encounters and the players' rolls, and before
 * that how to set the campaign up. Party has the PCs and the invite; Prep this game's own rules, NPCs
 * and homebrew; Wiki the pages everybody in it writes; Safety the lines and veils, codes of conduct and the X-Card; Notes
 * the session log and notes; Kith.town the schedule, which it keeps, so no other tab repeats it.
 */

import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState } from 'react'
import { Note } from '../builder/Note'
import { Part } from '../builder/Part'
import { PHONE } from '../builder/PhoneTop'
import { rollDamage } from '../builder/rolls'
import { Seal } from '../builder/Seal'
import { useCharacters } from '../builder/store'
import { useRoll } from '../builder/useRoll'
import { Afloat } from '../lib/Afloat'
import { download, fileName } from '../lib/backup'
import { navigate } from '../lib/router'
import { useMedia } from '../lib/useMedia'
import { AfterSession } from './AfterSession'
import { exportCampaigns } from './backup'
import { CampaignFrame, WhoIsIn } from './CampaignFrame'
import { Notes, Npcs, Sessions } from './CampaignNotes'
import { Countdowns } from './Countdowns'
import {
  type Campaign,
  clampFear,
  DOWNTIME,
  type Downtime,
  downtimeFear,
  type Encounter,
  newEncounter
} from './campaign'
import { useCampaignName } from './campaignName'
import { findAdversary } from './data'
import { budget, MAX_FEAR, type Pick, tierOf } from './encounter'
import { HandOver } from './HandOver'
import { HomebrewList } from './HomebrewView'
import { Invite, InviteFirst, InviteLink, useInviteFirst } from './Invite'
import { answerWanted, CampaignKith, useCampaignKith } from './KithTab'
import { StartSession, useJoined, usePlayers, useSeats } from './LiveTable'
import { Named } from './Named'
import { Party, sheetOf } from './Party'
import { counted } from './parts'
import { type Pc, partyLevel, resolve } from './party'
import { GmRolls } from './RollFeed'
import { RulesList } from './RulesView'
import { removeCampaign } from './remove'
import { CampaignSafety } from './Safety'
import { Setup, settingUp, useInvited } from './Setup'
import { CAMPAIGN_TABS, type CampaignTab, href, updateCampaign } from './store'
import { CampaignWiki } from './Wiki'

/** Points spent and available, for an encounter in a list. */
export function encounterBudget(c: Campaign, e: Encounter) {
  const picks: Pick[] = e.roster.flatMap(l => {
    const a = findAdversary(l.slug, c.homebrew)
    return a ? [{ slug: l.slug, type: a.type, tier: a.tier, count: l.count }] : []
  })
  return budget(e.partySize, e.tier, picks, e.choices)
}

export function Dashboard({ c, tab }: { c: Campaign; tab: CampaignTab }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const players = usePlayers(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const level = partyLevel(c, pcs)
  const tier = tierOf(level)
  const joined = useJoined(c)
  const [notDeleted, setNotDeleted] = useState<string | null>(null)
  const kith = useCampaignKith(c)
  const name = useCampaignName(c)
  const invited = useInvited(c)
  const [naming, setNaming] = useState(false)
  const setup = tab === 'overview' && (naming || settingUp(c, invited))
  const inviteFirst = useInviteFirst(c) && !setup
  const phone = useMedia(PHONE)

  const addEncounter = () => {
    const e = newEncounter(pcs.length || 4, tier, c.encounters.length + 1)
    updateCampaign(c.id, x => ({ ...x, encounters: [...x.encounters, e] }))
    navigate(href.encounter(c.id, e.id))
  }

  return (
    <CampaignFrame
      back={{ href: href.list, label: 'All campaigns' }}
      name={
        <CampaignName
          c={c}
          name={name}
          line={
            phone ? (
              <p>{pcs.length ? counted(pcs.length, 'PC') : 'No PCs yet'}</p>
            ) : (
              c.pitch.trim() && <p>{c.pitch}</p>
            )
          }
        />
      }
      fear={c.fear}
      onFear={fear => updateCampaign(c.id, x => ({ ...x, fear }))}
      rests={<Rests c={c} pcs={pcs.length} />}
      countdowns={<Countdowns c={c} few={phone} />}
      who={
        <WhoIsIn members={pcs.map(p => member(p, c, players))}>
          {/* Until there is a link, and while Overview says how to make one, it is not said twice. */}
          {invited && !setup && !(inviteFirst && tab === 'overview') && (
            <InviteLink c={c} joined={joined} />
          )}
        </WhoIsIn>
      }
      seal={
        <Seal
          level={level}
          tier={tier}
          name="Party level"
          lines={
            pcs.length
              ? [...pcs.map(p => `${p.level} ${p.name}`), `÷ ${pcs.length}, rounded`]
              : ['Set on the Party tab until a PC is added.']
          }
        />
      }
      tabs={CAMPAIGN_TABS}
      tab={tab}
      to={t => href.campaignTab(c.id, t)}
      counts={{ notes: c.sessions.length }}
      wants={{ kith: answerWanted(kith) }}
      acts={<StartSession c={c} />}
    >
      {tab === 'overview' && (
        <div className={`pane-body${joined ? ' two' : ''}`}>
          {(setup || c.encounters.length > 0) && (
            <div className="parts">
              <AfterSession kith={kith} />
              {inviteFirst && <InviteFirst c={c} />}
              {setup && (
                <Setup
                  c={c}
                  name={name}
                  naming={naming}
                  setNaming={setNaming}
                  invited={invited}
                  build={addEncounter}
                />
              )}
              {c.encounters.length > 0 && <Encounters c={c} add={addEncounter} />}
            </div>
          )}
          {joined && <GmRolls c={c} joined />}
          <div className="camp-more camp-foot">
            <button
              type="button"
              className="lnk"
              title="Save this campaign to a JSON file"
              onClick={() => download(fileName(c.name || 'campaign'), exportCampaigns([c]))}
            >
              Export
            </button>
            <HandOver c={c} />
            <button
              type="button"
              className="lnk del"
              onClick={() => {
                setNotDeleted(null)
                removeCampaign(c).then(
                  gone => gone && navigate(href.list),
                  (e: Error) => setNotDeleted(e.message)
                )
              }}
            >
              Delete campaign
            </button>
            {notDeleted && (
              <p className="live-error" role="alert">
                The campaign was not deleted. {notDeleted}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'party' && (
        <div className="pane-body">
          <Party c={c} pcs={pcs} characters={characters} />
          <Invite c={c} />
        </div>
      )}

      {tab === 'prep' && (
        <div className="pane-body two">
          <div className="parts">
            <RulesList c={c} />
            <HomebrewList c={c} tier={tier} />
          </div>
          <Npcs c={c} />
        </div>
      )}

      {tab === 'wiki' && (
        <div className="pane-body">
          <CampaignWiki c={c} />
        </div>
      )}

      {tab === 'safety' && (
        <div className="pane-body">
          <CampaignSafety c={c} />
        </div>
      )}

      {tab === 'notes' && (
        <div className="pane-body two">
          <Sessions c={c} />
          <Notes c={c} />
        </div>
      )}

      {tab === 'kith' && (
        <div className="pane-body">
          <CampaignKith c={c} kith={kith} />
        </div>
      )}
    </CampaignFrame>
  )
}

/** Its name and pitch. Until it has a name, Overview asks for one (`Setup.tsx`). */
function CampaignName({
  c,
  name,
  line
}: {
  c: Campaign
  name: ReturnType<typeof useCampaignName>
  line: ReactNode
}) {
  return (
    <>
      {c.name.trim() ? (
        <Named name={c.name} edit="Edit name and pitch" line={line} onDone={name.done}>
          <label className="wide">
            Campaign name
            <input
              value={name.value}
              maxLength={name.max}
              onChange={e => name.type(e.target.value)}
            />
          </label>
          <label className="wide">
            Pitch
            <textarea
              rows={2}
              value={c.pitch}
              placeholder="Description"
              onChange={e => updateCampaign(c.id, x => ({ ...x, pitch: e.target.value }))}
            />
          </label>
        </Named>
      ) : (
        <h1>New campaign</h1>
      )}
      <Afloat>
        <p className="start-said" role="alert">
          {name.failed}
        </p>
      </Afloat>
    </>
  )
}

/** One of the party as the dark half names them. */
function member(p: Pc, c: Campaign, players: ReturnType<typeof usePlayers>) {
  const { seat } = p.member
  const player = seat ? players.get(seat) : undefined
  return {
    key: p.member.id,
    name: p.character || !player ? p.name : null,
    sheet: sheetOf(p, c),
    // What a player brought is only known once the room is read: until then, as it was last.
    says: player ? player.name : p.character ? undefined : `level ${p.level}`
  }
}

function Encounters({ c, add }: { c: Campaign; add: () => void }) {
  return (
    <Part
      name="Encounters"
      act={
        <button type="button" className="lnk" onClick={add}>
          New encounter
        </button>
      }
    >
      <ul className="offers">
        {c.encounters.map(e => {
          const b = encounterBudget(c, e)
          const count = e.roster.reduce((n, l) => n + l.count, 0)
          const name = e.name || 'Untitled encounter'
          return (
            <li key={e.id}>
              <span>
                <a className="name" href={href.encounter(c.id, e.id)}>
                  {name}
                </a>
                <small>
                  Tier {e.tier}, {counted(count, 'adversary', 'adversaries')}, {b.spent} of{' '}
                  {b.total} Battle Points
                </small>
              </span>
            </li>
          )
        })}
      </ul>
    </Part>
  )
}

/**
 * The Fear a rest or a jump in time gives the GM (SRD pp.52, 184): one button
 * each, which rolls the dice and adds the Fear, up to 12.
 */
function Rests({ c, pcs }: { c: Campaign; pcs: number }) {
  /** What the last one rolled. It goes once the Fear it says there is has changed. */
  const [last, setLast] = useState<{ said: string; fear: number } | null>(null)
  if (last && last.fear !== c.fear) setLast(null)
  const gain = useRoll((kind: Downtime) => {
    const notation = downtimeFear(kind, pcs)
    const r = rollDamage(notation, false)
    if (!r) return
    const fear = clampFear(c.fear + r.total)
    updateCampaign(c.id, x => ({ ...x, fear: clampFear(x.fear + r.total) }))
    const label = DOWNTIME.find(d => d.key === kind)?.label ?? ''
    const capped = c.fear + r.total > MAX_FEAR ? ` (capped at ${MAX_FEAR})` : ''
    const later = kind === 'short' ? '' : ' You can advance a long-term countdown.'
    const said = `${label}: ${notation} rolled ${r.total}. Fear is ${fear}${capped}.${later}`
    setLast({ said, fear })
  })
  return (
    <Part
      name="Rests"
      heading={
        <Note
          as="h2"
          title="Rests"
          text="Rolls the Fear you gain from a rest or downtime, and adds it."
          page={52}
          href="/rules/downtime/"
        >
          Rests
        </Note>
      }
      of="roll the Fear you gain"
    >
      <div className="rests">
        {DOWNTIME.map(d => (
          <Button native size="sm" key={d.key}>
            <button type="button" className="mini" onClick={() => gain(d.key)}>
              {d.name} <small>{downtimeFear(d.key, pcs)}</small>
            </button>
          </Button>
        ))}
      </div>
      <p className="says" role="status">
        {last?.said}
      </p>
    </Part>
  )
}
