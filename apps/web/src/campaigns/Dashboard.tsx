/**
 * A campaign's page for its GM (`/campaigns/g/<id>/` and its tabs), in the frame its players have
 * too (`CampaignFrame.tsx`). On the dark half its name and pitch are written where they stand, and
 * Fear, the rests that give it and the countdowns are the GM's to press. Overview is what a session
 * needs: the encounters and the players' rolls. Party has the PCs and the invite; Table this game's
 * own rules, NPCs and homebrew; Safety the lines and veils, codes of conduct and the X-Card; Notes
 * the session log and notes; Kith.town the schedule, which it keeps, so no other tab repeats it.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { PageName } from '../builder/Halves'
import { Note } from '../builder/Note'
import { Part } from '../builder/Part'
import { rollDamage } from '../builder/rolls'
import { Seal } from '../builder/Seal'
import { useCharacters } from '../builder/store'
import { useRoll } from '../builder/useRoll'
import { Afloat } from '../lib/Afloat'
import { download, fileName } from '../lib/backup'
import { navigate } from '../lib/router'
import { MAX_NAME } from '../table/protocol'
import { renameTable, tableNow, useTables } from '../table/tables'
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
  MAX_FEAR,
  newEncounter
} from './campaign'
import { findAdversary } from './data'
import { budget, type Pick, tierOf } from './encounter'
import { Fear } from './Fear'
import { HomebrewList } from './HomebrewView'
import { Invite, InviteLink } from './Invite'
import { answerWanted, CampaignKith, useCampaignKith } from './KithTab'
import {
  StartSession,
  useCampaignTable,
  useJoined,
  useLinked,
  usePlayers,
  useSeats
} from './LiveTable'
import { Party, sheetOf } from './Party'
import { counted, InPlace } from './parts'
import { type Pc, partyLevel, resolve } from './party'
import { GmRolls } from './RollFeed'
import { RulesList } from './RulesView'
import { removeCampaign } from './remove'
import { adopted } from './rulesets'
import { CampaignSafety } from './Safety'
import { CAMPAIGN_TABS, type CampaignTab, href, updateCampaign } from './store'
import { campaignSync } from './sync'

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
  const patch = (p: Partial<Campaign>) => updateCampaign(c.id, x => ({ ...x, ...p }))

  const addEncounter = () => {
    const e = newEncounter(pcs.length || 4, tier, c.encounters.length + 1)
    updateCampaign(c.id, x => ({ ...x, encounters: [...x.encounters, e] }))
    navigate(href.encounter(c.id, e.id))
  }

  const counts: Partial<Record<CampaignTab, number>> = {
    table:
      adopted(c.rules).length +
      c.rules.homebrew.length +
      c.npcs.length +
      c.homebrew.adversaries.length +
      c.homebrew.environments.length,
    notes: c.sessions.length
  }

  return (
    <CampaignFrame
      side={
        <>
          <PageName
            back={{ href: href.list, label: 'All campaigns' }}
            title={<CampaignName c={c} />}
          >
            <InPlace
              className="pitch"
              label="Campaign pitch"
              value={c.pitch}
              placeholder="A one-line pitch"
              wide={40}
              onChange={pitch => patch({ pitch })}
            />
          </PageName>
          <Fear value={c.fear} onChange={fear => patch({ fear })} />
          <Rests c={c} pcs={pcs.length} />
          <Countdowns c={c} />
          <WhoIsIn members={pcs.map(p => member(p, c, players))}>
            <InviteLink c={c} joined={joined} />
          </WhoIsIn>
        </>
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
      counts={counts}
      wants={{ kith: answerWanted(kith) }}
      acts={<StartSession c={c} />}
    >
      {tab === 'overview' && (
        <div className={`pane-body${joined ? ' two' : ''}`}>
          <Encounters c={c} add={addEncounter} />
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

      {tab === 'table' && (
        <div className="pane-body two">
          <div className="parts">
            <RulesList c={c} />
            <HomebrewList c={c} tier={tier} />
          </div>
          <Npcs c={c} />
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

/**
 * Its name, written where it stands. One Kith.town keeps is renamed there once it is typed, and
 * says so when it can't be.
 */
function CampaignName({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const linked = useLinked(c)
  const { read } = useTables()
  // Until the site has said, it may be Kith.town's: the name waits rather than be undone.
  const held = linked || (!read && campaignSync.goesFromAccount(c.id))
  const [typed, setTyped] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const take = (name: string) => updateCampaign(c.id, x => ({ ...x, name }))
  const done = async () => {
    const name = typed?.trim()
    if (name && name !== c.name) {
      try {
        const table = info ?? (await tableNow(c.id))
        take(table ? await renameTable(table.id, name) : name)
      } catch (e) {
        setFailed((e as Error).message)
      }
    }
    // Typed on meanwhile, that is for the next time they leave it.
    setTyped(now => (now === typed ? null : now))
  }
  return (
    <>
      <InPlace
        label="Campaign name"
        value={typed ?? c.name}
        placeholder="Name the campaign"
        max={MAX_NAME}
        wide={18}
        onChange={name => {
          setFailed(null)
          if (held) setTyped(name)
          else take(name)
        }}
        onDone={() => void done()}
      />
      <Afloat>
        <p className="start-said" role="alert">
          {failed}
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
    name: p.name,
    sheet: sheetOf(p, c),
    // What a player brought is only known once the room is read: until then, as it was last.
    says: !p.character
      ? player
        ? 'choosing a character'
        : `level ${p.level}`
      : player && player.name !== p.name
        ? player.name
        : undefined
  }
}

function Encounters({ c, add }: { c: Campaign; add: () => void }) {
  return (
    <Part
      name="Encounters"
      act={
        c.encounters.length > 0 && (
          <button type="button" className="lnk" onClick={add}>
            New encounter
          </button>
        )
      }
    >
      {c.encounters.length === 0 ? (
        <>
          <p className="says">Spend Battle Points on adversaries, and set the scene around them.</p>
          <Button native>
            <button type="button" className="btn" onClick={add}>
              Build the first encounter
            </button>
          </Button>
        </>
      ) : (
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
      )}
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
    const later =
      kind === 'short' ? '' : ' Advance any long-term countdowns as the story calls for.'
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
          text="On a short or long rest, or across extended downtime, you gain Fear. Each button rolls it and adds it."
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
