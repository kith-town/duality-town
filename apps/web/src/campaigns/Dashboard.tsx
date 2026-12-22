/**
 * A campaign's page for its GM (`/campaigns/g/<id>/` and its tabs).
 */

import { Campaign as CampaignLayout } from 'kithtown/kith/ui/react/campaign'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { rollDamage } from '../builder/rolls'
import { useCharacters } from '../builder/store'
import { navigate } from '../lib/router'
import { MAX_NAME } from '../table/protocol'
import { Countdowns, Npcs, Sessions } from './CampaignNotes'
import { CampaignTop, FearBox, NextCountdown, stepped } from './CampaignTop'
import {
  type Campaign,
  clampFear,
  DOWNTIME,
  type Downtime,
  downtimeFear,
  MAX_FEAR,
  newEncounter
} from './campaign'
import { findAdversary } from './data'
import { budget, type Pick, tierOf } from './encounter'
import { HomebrewList } from './HomebrewView'
import {
  CampaignKith,
  CampaignStopSign,
  InvitePlayers,
  StartSession,
  useJoined,
  useSeats
} from './LiveTable'
import { Party } from './Party'
import { Bubble, Head, Panel } from './parts'
import { partyLevel, resolve } from './party'
import { GmRolls } from './RollFeed'
import { RulesList } from './RulesView'
import { adopted } from './rulesets'
import { CAMPAIGN_TABS, type CampaignTab, href, updateCampaign } from './store'

/** Points spent and available, for an encounter in a list. */
export function encounterBudget(c: Campaign, e: Campaign['encounters'][number]) {
  const picks: Pick[] = e.roster.flatMap(l => {
    const a = findAdversary(l.slug, c.homebrew)
    return a ? [{ slug: l.slug, type: a.type, tier: a.tier, count: l.count }] : []
  })
  return budget(e.partySize, e.tier, picks, e.choices)
}

/**
 * The GM's campaign page, in the layout every campaign page in the Kith.town
 * family shares (`<st-campaign>`): the plum bar with the actions and the stop
 * sign, then Fear, the nearest countdown and the tabs (`CampaignTop.tsx`), the
 * open tab's sections, and a rail beside them with the players' rolls. The
 * invite is the rail's until somebody has joined, then the Party tab's.
 * Overview, the campaign's home, opens on its Kith.town section
 * (`CampaignKith`), then what a session needs (rests, countdowns, encounters); Party the PCs; Table this game's own rules, NPCs and homebrew;
 * Notes the session log and notes. Kith.town keeps the schedule, so no tab
 * repeats it.
 */
export function Dashboard({ c, tab }: { c: Campaign; tab: CampaignTab }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const level = partyLevel(c, pcs)
  const tier = tierOf(level)
  const set = (change: (c: Campaign) => Campaign) => updateCampaign(c.id, change)
  const joined = useJoined(c)
  const patch = (p: Partial<Campaign>) => set(x => ({ ...x, ...p }))

  const addEncounter = () => {
    const e = newEncounter(pcs.length || 4, tier, c.encounters.length + 1)
    set(x => ({ ...x, encounters: [...x.encounters, e] }))
    navigate(href.encounter(c.id, e.id))
  }

  const counts: Record<CampaignTab, number | undefined> = {
    overview: undefined,
    party: pcs.length || undefined,
    table:
      adopted(c.rules).length +
        c.rules.homebrew.length +
        c.npcs.length +
        c.homebrew.adversaries.length +
        c.homebrew.environments.length || undefined,
    notes: c.sessions.length || undefined
  }

  return (
    <CampaignLayout className="camp camp-dash" railLabel="The table">
      <header slot="head" className="camp-bar">
        <a className="camp-back" href={href.list} aria-label="All campaigns">
          ‹
        </a>
        <div className="camp-bar-name">
          <input
            className="camp-name"
            value={c.name}
            maxLength={MAX_NAME}
            placeholder="Name the campaign"
            aria-label="Campaign name"
            onChange={e => patch({ name: e.target.value })}
          />
          <input
            className="camp-pitch"
            value={c.pitch}
            placeholder="A one-line pitch"
            aria-label="Campaign pitch"
            onChange={e => patch({ pitch: e.target.value })}
          />
        </div>
        <div className="camp-bar-stats">
          <Bubble
            value={level}
            label="Level"
            sub={`Tier ${tier}`}
            lines={
              pcs.length
                ? [...pcs.map(p => `${p.level} ${p.name}`), `÷ ${pcs.length}, rounded`]
                : ['Set by the campaign until a PC is added']
            }
            total={level}
          />
        </div>
        {/* With none yet, "Build the first encounter" on Overview is the one button. */}
        {c.encounters.length > 0 && (
          <Button native variant="primary">
            <button type="button" className="btn gold" onClick={addEncounter}>
              New encounter
            </button>
          </Button>
        )}
        <StartSession c={c} />
        <CampaignStopSign c={c} />
      </header>

      <CampaignTop
        tabs={CAMPAIGN_TABS}
        tab={tab}
        to={t => href.campaignTab(c.id, t)}
        counts={counts}
      >
        <FearBox value={c.fear} onChange={fear => patch({ fear })} />
        <NextCountdown
          list={c.countdowns}
          onStep={(cd, by) => set(x => ({ ...x, countdowns: stepped(x.countdowns, cd.id, by) }))}
        />
      </CampaignTop>

      {tab === 'overview' && (
        <div className="camp-home">
          <CampaignKith c={c} />
          <div className="camp-cols two">
            <section className="camp-col" aria-label="Countdowns">
              <Panel title="Countdowns" aside={c.countdowns.length || undefined}>
                <Countdowns c={c} />
              </Panel>
            </section>

            <section className="camp-col" aria-label="Encounters and rests">
              <Panel title="Encounters" aside={c.encounters.length || undefined}>
                {c.encounters.length === 0 ? (
                  <Button native>
                    <button type="button" className="camp-empty" onClick={addEncounter}>
                      Build the first encounter
                    </button>
                  </Button>
                ) : (
                  <ul className="enc-list">
                    {c.encounters.map(e => {
                      const b = encounterBudget(c, e)
                      const count = e.roster.reduce((n, l) => n + l.count, 0)
                      return (
                        <li key={e.id} className={`enc-row s-${e.status}`}>
                          <a className="enc-row-main" href={href.encounter(c.id, e.id)}>
                            <span className="pcard-banner">
                              <small>Tier</small>
                              {e.tier}
                            </span>
                            <span className="enc-row-title">
                              <b>{e.name || 'Untitled encounter'}</b>
                              <small>
                                {count} {count === 1 ? 'adversary' : 'adversaries'} · {e.partySize}{' '}
                                PCs
                              </small>
                            </span>
                            <span
                              className={`bp-chip${b.left < 0 ? ' over' : ''}`}
                              title="Battle Points spent of the budget"
                            >
                              {b.spent}/{b.total}
                              <small> BP</small>
                            </span>
                          </a>
                          {e.status !== 'planned' && (
                            <span className="enc-row-status">{e.status}</span>
                          )}
                          <a className="mini" href={href.run(c.id, e.id)}>
                            {{ planned: 'Run', running: 'Resume', done: 'Look back' }[e.status]}
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Panel>

              {/* Last, so what a rest rolled is said under it and moves nothing else here. */}
              <Panel title="Rests">
                <div className="camp-fear">
                  {c.fear === 0 && pcs.length > 0 && (
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini"
                        onClick={() => patch({ fear: Math.min(MAX_FEAR, pcs.length) })}
                        title="You start a campaign with 1 Fear per PC (SRD p.87)"
                      >
                        Starting Fear: {pcs.length}
                      </button>
                    </Button>
                  )}
                  <DowntimeFear c={c} pcs={pcs.length} />
                </div>
              </Panel>
            </section>
          </div>
        </div>
      )}

      {tab === 'party' && (
        <section className="camp-party" aria-label="Party">
          <Head aside={pcs.length ? `${pcs.length} PCs` : undefined}>Party</Head>
          <Party c={c} pcs={pcs} characters={characters} />
          {pcs.length === 0 && (
            <label className="camp-level">
              Party level
              <input
                type="number"
                min={1}
                max={10}
                value={c.partyLevel}
                onChange={e =>
                  patch({ partyLevel: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })
                }
              />
            </label>
          )}
          {joined && (
            <>
              <Panel title="Invite">
                <InvitePlayers c={c} />
              </Panel>
            </>
          )}
        </section>
      )}

      {tab === 'table' && (
        <div className="camp-cols two">
          <section className="camp-col" aria-label="Rules">
            <Panel
              title="Rules"
              aside={adopted(c.rules).length + c.rules.homebrew.length || undefined}
            >
              <RulesList c={c} />
            </Panel>
            <Panel
              title="Homebrew"
              aside={c.homebrew.adversaries.length + c.homebrew.environments.length || undefined}
            >
              <HomebrewList c={c} tier={tier} />
            </Panel>
          </section>
          <section className="camp-col" aria-label="NPCs">
            <Panel title="NPCs" aside={c.npcs.length || undefined}>
              <Npcs c={c} />
            </Panel>
          </section>
        </div>
      )}

      {tab === 'notes' && (
        <div className="camp-cols two">
          <section className="camp-col" aria-label="Session log">
            <Panel title="Sessions" aside={c.sessions.length || undefined}>
              <Sessions c={c} />
            </Panel>
          </section>
          <section className="camp-col" aria-label="Notes">
            <Panel title="Notes">
              <p className="who-sees">Only you see this.</p>
              <textarea
                className="camp-notes"
                value={c.notes}
                placeholder="Threads, secrets, names to remember"
                aria-label="Campaign notes"
                onChange={e => patch({ notes: e.target.value })}
              />
            </Panel>
          </section>
        </div>
      )}

      <section slot="rail" className="camp-rail" aria-label={joined ? 'Rolls' : 'Players'}>
        {!joined && (
          <Panel title="Players">
            <InvitePlayers c={c} />
          </Panel>
        )}
        <GmRolls c={c} joined={joined} />
      </section>
    </CampaignLayout>
  )
}

/**
 * The Fear a rest or a jump in time gives the GM (SRD pp.52, 184): one button
 * each, which rolls the dice and adds the Fear, up to 12.
 */
function DowntimeFear({ c, pcs }: { c: Campaign; pcs: number }) {
  const [last, setLast] = useState<string | null>(null)
  const gain = (kind: Downtime) => {
    const notation = downtimeFear(kind, pcs)
    const r = rollDamage(notation, false)
    if (!r) return
    const fear = clampFear(c.fear + r.total)
    updateCampaign(c.id, x => ({ ...x, fear: clampFear(x.fear + r.total) }))
    const label = DOWNTIME.find(d => d.key === kind)?.label ?? ''
    const capped = c.fear + r.total > MAX_FEAR ? ` (capped at ${MAX_FEAR})` : ''
    const later =
      kind === 'short' ? '' : ' Advance any long-term countdowns as the story calls for.'
    setLast(`${label}: ${notation} rolled ${r.total}. Fear is ${fear}${capped}.${later}`)
  }
  return (
    <div className="downtime-fear">
      <span className="muted">The party rests:</span>
      {DOWNTIME.map(d => (
        <Button native size="sm" key={d.key}>
          <button
            type="button"
            className="mini"
            onClick={() => gain(d.key)}
            title={`Gain ${downtimeFear(d.key, pcs)} Fear (SRD p.${d.page})`}
          >
            {d.label} <small>+{downtimeFear(d.key, pcs)}</small>
          </button>
        </Button>
      ))}
      <p className="muted" role="status">
        {last}
      </p>
    </div>
  )
}
