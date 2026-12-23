/**
 * The encounter builder, `/campaigns/g/<id>/e/<eid>/`. On the dark half the fight itself: whom it is
 * for, its Battle Points, and who is in it so far. On the light half what goes in it, a tab each:
 * the adversaries to choose from, and the scene around them.
 */

import { Button } from 'kithtown/ui/react/button'
import { Halves, PageName } from '../builder/Halves'
import { Note } from '../builder/Note'
import { Part } from '../builder/Part'
import { useCharacters } from '../builder/store'
import { navigate } from '../lib/router'
import { offerUndo, putBack } from '../lib/undo'
import { AdversaryList } from './AdversaryList'
import type { Campaign, Encounter } from './campaign'
import { ENVIRONMENTS, findEnvironment, pageOf } from './data'
import {
  BP_COST,
  type Budget,
  budget,
  type Choices,
  HEAVY,
  INTENSITY,
  LIGHT,
  lineCost
} from './encounter'
import { picksOf, setTable, withCount, withOneMore } from './fight'
import { useSeats } from './LiveTable'
import { Check, counted, EntryOptions, InPlace } from './parts'
import { partyTier, resolve } from './party'
import { EnvironmentCard } from './StatBlocks'
import { ENCOUNTER_TABS, type EncounterTab, href, updateCampaign } from './store'

const TAB_NAMES: Record<EncounterTab, string> = { adversaries: 'Adversaries', scene: 'Scene' }

/** What the button that opens the run screen says. */
const RUN_LABEL: Record<Encounter['status'], string> = {
  planned: 'Run encounter',
  running: 'Resume',
  done: 'Reopen'
}
const LEVELS = ['', 'Level 1', 'Levels 2–4', 'Levels 5–7', 'Levels 8–10']

type Patch = (p: Partial<Encounter>) => void

export default function EncounterView({
  c,
  e,
  tab
}: {
  c: Campaign
  e: Encounter
  tab: EncounterTab
}) {
  const set = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, x => ({
      ...x,
      encounters: x.encounters.map(y => (y.id === e.id ? change(y) : y))
    }))
  const patch: Patch = p => set(x => ({ ...x, ...p }))

  const picks = picksOf(c, e)
  const b = budget(e.partySize, e.tier, picks, e.choices)

  // Resume and Reopen keep every mark; the run screen has Start over.
  const run = () => {
    patch({ status: 'running', table: setTable(c, e, e.table) })
    navigate(href.run(c.id, e.id))
  }

  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const party = { partySize: pcs.length, tier: partyTier(c, pcs) }
  const stale =
    pcs.length > 0 &&
    e.status === 'planned' &&
    (party.partySize !== e.partySize || party.tier !== e.tier)

  return (
    <Halves
      className="camp enc"
      side={
        <>
          <PageName
            back={{ href: href.campaign(c.id), label: c.name || 'The campaign' }}
            title={
              <InPlace
                label="Encounter name"
                value={e.name}
                placeholder="Name the encounter"
                wide={18}
                onChange={name => patch({ name })}
              />
            }
          />
          <div className="dials">
            <Dial
              name="PCs"
              value={e.partySize}
              max={8}
              less="One PC fewer"
              more="One more PC"
              onChange={partySize => patch({ partySize })}
            />
            <Dial
              name="Tier"
              says={LEVELS[e.tier]}
              value={e.tier}
              max={4}
              less="A lower tier"
              more="A higher tier"
              onChange={tier => patch({ tier })}
            />
          </div>
          {stale && (
            <p className="notice enc-stale">
              Your party is now {counted(party.partySize, 'PC')} at Tier {party.tier}.{' '}
              <Button native size="sm">
                <button type="button" className="mini" onClick={() => patch(party)}>
                  Use these
                </button>
              </Button>
            </p>
          )}
          <Points b={b} />
          <Adjust b={b} e={e} patch={patch} heavy={picks.some(p => HEAVY.includes(p.type))} />
          <InThisFight c={c} e={e} b={b} set={set} />
        </>
      }
    >
      <div className="sheet-bar">
        <nav className="sheet-tabs" aria-label="Encounter">
          {ENCOUNTER_TABS.map(t => (
            <a
              key={t}
              href={href.encounter(c.id, e.id, t)}
              aria-current={t === tab ? 'page' : undefined}
            >
              {TAB_NAMES[t]}
            </a>
          ))}
        </nav>
        <div className="acts">
          <Button native variant="primary">
            <button type="button" className="btn" onClick={run}>
              {RUN_LABEL[e.status]}
            </button>
          </Button>
        </div>
      </div>
      {tab === 'scene' ? (
        <Scene c={c} e={e} patch={patch} />
      ) : (
        <AdversaryList
          c={c}
          e={e}
          left={b.left}
          total={b.total}
          onAdd={a => set(x => withOneMore(c, x, a))}
        />
      )}
    </Halves>
  )
}

/** A number the GM sets, over its name. */
function Dial({
  name,
  says,
  value,
  max,
  less,
  more,
  onChange
}: {
  name: string
  says?: string | undefined
  value: number
  max: number
  less: string
  more: string
  onChange: (n: number) => void
}) {
  return (
    <div className="figure">
      <span className="stepper">
        <button
          type="button"
          aria-label={less}
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <b className="num">{value}</b>
        <button
          type="button"
          aria-label={more}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </span>
      <span className="figure-name">
        {name}
        {says && <small>{says}</small>}
      </span>
    </div>
  )
}

/** What there is to spend, a mark to a point: gold once spent, red over what there is. */
function Points({ b }: { b: Budget }) {
  return (
    <section className="guard" aria-label="Battle Points">
      <div className="figure points">
        <Note
          className="num"
          label={`${b.left} Battle Points left`}
          title="Battle Points"
          text="A fair fight spends about all of these. Each type of adversary has its own cost."
          lines={b.working}
          total={b.total}
          page={94}
          href="/rules/adversaries-and-environments/#building-balanced-encounters"
        >
          {b.left < 0 ? `−${-b.left}` : b.left}
        </Note>
        <span className="figure-name">left</span>
      </div>
      <div className="vital">
        <div className="vital-name">
          <h2>Battle Points</h2>
          <span className="of">
            {b.spent} of {b.total} spent
          </span>
        </div>
        <div
          className="bp-bar"
          role="img"
          aria-label={`${b.spent} of ${b.total} Battle Points spent`}
        >
          {Array.from({ length: Math.max(b.spent, b.total) }, (_, i) => (
            <i key={i} className={i >= b.total ? 'over' : i < b.spent ? 'on' : undefined} />
          ))}
        </div>
      </div>
    </section>
  )
}

const PACES: [pace: Choices['pace'], name: string, points: string][] = [
  ['easier', 'Easier', '−1'],
  ['standard', 'Standard', ''],
  ['harder', 'Harder', '+2']
]

/** What changes the points: the GM's own choices, then what follows from who is in the fight. */
function Adjust({
  b,
  e,
  patch,
  heavy
}: {
  b: Budget
  e: Encounter
  patch: Patch
  /** A Bruiser, Horde, Leader or Solo is in it: the point for having none is gone. */
  heavy: boolean
}) {
  const choose = (p: Partial<Choices>) => patch({ choices: { ...e.choices, ...p } })
  return (
    <div className="adjust">
      <fieldset className="facets" aria-label="How hard a fight">
        {PACES.map(([pace, name, points]) => (
          <Button native size="sm" key={pace}>
            <button
              type="button"
              className="facet"
              aria-pressed={e.choices.pace === pace}
              onClick={() => choose({ pace })}
            >
              {name}
              {points && <small>{points}</small>}
            </button>
          </Button>
        ))}
      </fieldset>
      <Check checked={e.choices.damageBoost} onChange={damageBoost => choose({ damageBoost })}>
        +1d4 (or +2) to all adversary damage <span className="of">−2</span>
      </Check>
      {b.adjustments
        .filter(a => a.auto)
        .map(a => (
          <p key={a.key} className="adj-row">
            {a.label}{' '}
            <span className="of">
              {a.value > 0 ? '+' : '−'}
              {Math.abs(a.value)}
            </span>
          </p>
        ))}
      {heavy && (
        <p className="adj-row gone">
          <s>
            {LIGHT} <span className="of">+1</span>
          </s>{' '}
          No longer applies
        </p>
      )}
    </div>
  )
}

/** Who is in it so far, how many of each and what they cost. */
function InThisFight({
  c,
  e,
  b,
  set
}: {
  c: Campaign
  e: Encounter
  b: Budget
  set: (change: (e: Encounter) => Encounter) => void
}) {
  const picks = picksOf(c, e)
  const heavy = picks.some(p => HEAVY.includes(p.type))
  const higher = picks.filter(p => p.tier > e.tier)
  return (
    <section className="cds" aria-label="In this fight">
      <div className="part-head">
        <h2>In this fight</h2>
        {picks.length > 0 && (
          <span className="of">
            {counted(
              picks.reduce((n, p) => n + p.count, 0),
              'adversary',
              'adversaries'
            )}
          </span>
        )}
      </div>
      {picks.length === 0 ? (
        <p className="says">
          Nobody yet. A Solo or Leader anchors a fight; Minions come in groups the size of the
          party.
        </p>
      ) : (
        <ul>
          {picks.map(p => {
            const name = p.a.name || 'Unnamed adversary'
            const spent = lineCost(p.type, p.count, e.partySize)
            return (
              <li key={p.slug} className="tally">
                <span className="tally-what">
                  <a href={pageOf('adversaries', p.a) ?? href.homebrew(c.id, p.slug, e.id)}>
                    {name}
                  </a>
                  <small>
                    {p.a.homebrew && 'Homebrew '}
                    {p.tier !== e.tier && `Tier ${p.tier} `}
                    {p.type},{' '}
                    <Note
                      title={counted(spent, 'Battle Point')}
                      text={
                        p.type === 'Minion'
                          ? `${counted(p.count, 'Minion')} in groups of ${e.partySize}, 1 point a group.`
                          : `${p.count} × ${BP_COST[p.type]} for a ${p.type}.`
                      }
                    >
                      {counted(spent, 'point')}
                    </Note>
                  </small>
                </span>
                <span className="stepper">
                  <button
                    type="button"
                    aria-label={`One fewer ${name}`}
                    onClick={() =>
                      set(x =>
                        withCount(c, x, p.slug, p.count - (p.type === 'Minion' ? e.partySize : 1))
                      )
                    }
                  >
                    −
                  </button>
                  <b className="num">{p.count}</b>
                  <button
                    type="button"
                    aria-label={`One more ${name}`}
                    onClick={() => set(x => withOneMore(c, x, p.a))}
                  >
                    +
                  </button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {b.left < 0 && (
        <p className="notice enc-warn">
          {counted(-b.left, 'point')} over budget
          {heavy && b.left === -1 && ', because the +1 above no longer applies'}. Drop an adversary,
          or accept a harder fight.
        </p>
      )}
      {higher.length > 0 && (
        <p className="says">
          {higher.map(p => p.a.name).join(', ')} {higher.length === 1 ? 'is' : 'are'} from a higher
          tier. The SRD says to adjust their stats for the party (SRD p.93).
        </p>
      )}
    </section>
  )
}

/** What is around the fight: how much Fear it is worth, where it is, and the GM's own notes. */
function Scene({ c, e, patch }: { c: Campaign; e: Encounter; patch: Patch }) {
  const env = findEnvironment(e.environment, c.homebrew)
  const remove = () => {
    const at = c.encounters.findIndex(x => x.id === e.id)
    navigate(href.campaign(c.id))
    updateCampaign(c.id, x => ({ ...x, encounters: x.encounters.filter(y => y.id !== e.id) }))
    offerUndo(`Deleted ${e.name || 'the encounter'}`, () =>
      updateCampaign(c.id, x => ({ ...x, encounters: putBack(x.encounters, e, at) }))
    )
  }
  return (
    <div className="pane-body two">
      <div className="parts">
        <Part
          name="Fear to spend"
          heading={
            <Note
              as="h2"
              title="Fear to spend"
              text="How much of your Fear a scene is worth, by how much it matters to the story."
              page={88}
              href="/rules/core-gm-mechanics/#using-fear"
            >
              Fear to spend
            </Note>
          }
          of={INTENSITY.find(i => i.key === e.intensity)?.fear}
        >
          <fieldset className="facets" aria-label="What sort of scene">
            {INTENSITY.map(i => (
              <Button native size="sm" key={i.key}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={e.intensity === i.key}
                  title={`Spend ${i.fear} Fear`}
                  onClick={() => patch({ intensity: i.key })}
                >
                  {i.label}
                </button>
              </Button>
            ))}
          </fieldset>
        </Part>
        <Part name="Environment">
          <select
            value={e.environment ?? ''}
            aria-label="Environment"
            onChange={ev => patch({ environment: ev.target.value || null })}
          >
            <option value="">No environment</option>
            <EntryOptions mine={c.homebrew.environments} srd={ENVIRONMENTS} />
          </select>
          {env && <EnvironmentCard e={env} />}
        </Part>
      </div>
      <div className="parts">
        <Part name="Notes">
          <textarea
            className="notes"
            value={e.notes}
            placeholder="Objective, terrain, what the adversaries want"
            aria-label="Encounter notes"
            onChange={ev => patch({ notes: ev.target.value })}
          />
        </Part>
        <button type="button" className="lnk" onClick={remove}>
          Delete encounter
        </button>
      </div>
    </div>
  )
}
