/**
 * The encounter builder: browse the SRD's adversaries, spend Battle Points on
 * them, pick an environment and a scene's weight, then run it.
 */

import { Button } from 'kithtown/ui/react/button'
import { useMemo, useState } from 'react'
import { Calc } from '../builder/marks'
import { useCharacters } from '../builder/store'
import { navigate } from '../lib/router'
import { offerUndo, putBack } from '../lib/undo'
import type { Campaign, Encounter } from './campaign'
import {
  ADVERSARIES,
  type Adversary,
  ENVIRONMENTS,
  findEnvironment,
  pageOf,
  TYPE_COLOR,
  TYPE_NOTES,
  TYPES
} from './data'
import { type AdversaryType, BP_COST, budget, HEAVY, INTENSITY, LIGHT, lineCost } from './encounter'
import { picksOf, setTable, withCount, withOneMore } from './fight'
import { CampaignStopSign, useSeats } from './LiveTable'
import { AdversaryCard, Bubble, EnvironmentCard, Panel } from './parts'
import { partyTier, resolve } from './party'
import { addHomebrew, href, updateCampaign } from './store'

/** What the button that opens the run screen says. */
const RUN_LABEL: Record<Encounter['status'], string> = {
  planned: 'Run encounter',
  running: 'Resume',
  done: 'Reopen'
}

export default function EncounterView({ c, e }: { c: Campaign; e: Encounter }) {
  const set = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, x => ({
      ...x,
      encounters: x.encounters.map(y => (y.id === e.id ? change(y) : y))
    }))
  const patch = (p: Partial<Encounter>) => set(x => ({ ...x, ...p }))

  const picks = picksOf(c, e)
  const b = budget(e.partySize, e.tier, picks, e.choices)
  const env = findEnvironment(e.environment, c.homebrew)

  const setCount = (slug: string, count: number) => set(x => withCount(c, x, slug, count))
  const add = (a: Adversary) => set(x => withOneMore(c, x, a))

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

  const remove = () => {
    const at = c.encounters.findIndex(x => x.id === e.id)
    navigate(href.campaign(c.id))
    updateCampaign(c.id, x => ({ ...x, encounters: x.encounters.filter(y => y.id !== e.id) }))
    offerUndo(`Deleted ${e.name || 'the encounter'}`, () =>
      updateCampaign(c.id, x => ({ ...x, encounters: putBack(x.encounters, e, at) }))
    )
  }

  const heavy = picks.some(p => HEAVY.includes(p.type))
  const higher = picks.filter(p => p.tier > e.tier)

  return (
    <div className="camp enc">
      <header className="camp-bar">
        <a className="camp-back" href={href.campaign(c.id)} aria-label="Back to the campaign">
          ‹
        </a>
        <div className="camp-bar-name">
          <input
            className="camp-name"
            value={e.name}
            placeholder="Name the encounter"
            aria-label="Encounter name"
            onChange={ev => patch({ name: ev.target.value })}
          />
          <span className="camp-pitch-static">{c.name || 'Untitled campaign'}</span>
        </div>
        <div className="camp-bar-stats">
          <Stepper
            label="PCs"
            sub="in this fight"
            value={e.partySize}
            min={1}
            max={8}
            onChange={partySize => patch({ partySize })}
          />
          <Stepper
            label="Tier"
            sub={['', 'Level 1', 'Levels 2–4', 'Levels 5–7', 'Levels 8–10'][e.tier]}
            value={e.tier}
            min={1}
            max={4}
            onChange={tier => patch({ tier })}
          />
          <Bubble
            value={b.left}
            label="BP left"
            sub={`${b.spent} of ${b.total} spent`}
            lines={b.working}
            total={`${b.total} Battle Points`}
            gold={b.left === 0}
          />
        </div>
        <div className="enc-acts">
          <CampaignStopSign c={c} />
          <Button native variant="primary">
            <button type="button" className="btn gold" onClick={run}>
              {RUN_LABEL[e.status]}
            </button>
          </Button>
        </div>
      </header>

      {stale && (
        <p className="enc-warn soft enc-stale">
          Your party is now {party.partySize} {party.partySize === 1 ? 'PC' : 'PCs'} at Tier{' '}
          {party.tier}. This fight is for {e.partySize} at Tier {e.tier}.{' '}
          <Button native size="sm">
            <button type="button" className="mini" onClick={() => patch(party)}>
              Use these
            </button>
          </Button>
        </p>
      )}

      <div className="enc-cols">
        <section className="enc-browse" aria-label="Adversaries">
          <p className="enc-left" aria-hidden="true">
            <b>{b.left}</b> of {b.total} Battle Points left
          </p>
          <Browser c={c} e={e} onAdd={add} />
        </section>

        <section className="enc-side" aria-label="This encounter">
          <Panel
            title="Battle Points"
            aside={
              <Calc lines={b.working} total={b.total} end>
                <b>
                  {b.spent}/{b.total}
                </b>{' '}
                BP
              </Calc>
            }
          >
            <p className="enc-help">
              A fair fight spends about all of these. Each adversary type has its own cost.
            </p>
            <BpBar spent={b.spent} total={b.total} />
            <div className="adjust">
              <div className="seg">
                {(
                  [
                    ['easier', 'Easier', '−1'],
                    ['standard', 'Standard', ''],
                    ['harder', 'Harder', '+2']
                  ] as const
                ).map(([k, label, v]) => (
                  <Button native key={k}>
                    <button
                      type="button"
                      aria-pressed={e.choices.pace === k}
                      className={e.choices.pace === k ? 'on' : ''}
                      onClick={() => patch({ choices: { ...e.choices, pace: k } })}
                    >
                      {label}
                      {v && <small> {v}</small>}
                    </button>
                  </Button>
                ))}
              </div>
              <label className="adj-row">
                <input
                  type="checkbox"
                  checked={e.choices.damageBoost}
                  onChange={ev =>
                    patch({ choices: { ...e.choices, damageBoost: ev.target.checked } })
                  }
                />
                <span>+1d4 (or +2) to all adversary damage</span>
                <b>−2</b>
              </label>
              {b.adjustments
                .filter(a => a.auto)
                .map(a => (
                  <p key={a.key} className="adj-row auto">
                    <span className="auto-tag">Auto</span>
                    <span>{a.label}</span>
                    <b>
                      {a.value > 0 ? '+' : '−'}
                      {Math.abs(a.value)}
                    </b>
                  </p>
                ))}
              {heavy && (
                <p className="adj-row auto gone">
                  <span className="auto-tag">Auto</span>
                  <span>
                    <s>{LIGHT}</s> No longer applies
                  </span>
                  <b>
                    <s>+1</s>
                  </b>
                </p>
              )}
            </div>
          </Panel>

          <Panel
            title="Roster"
            aside={
              picks.length ? `${picks.reduce((n, p) => n + p.count, 0)} adversaries` : undefined
            }
          >
            {picks.length === 0 ? (
              <p className="camp-empty static">
                Add adversaries from the list. A Solo or Leader anchors a fight; Minions come in
                groups the size of the party.
              </p>
            ) : (
              <ul className="roster-lines">
                {picks.map(p => (
                  <li key={p.slug} style={{ '--c': TYPE_COLOR[p.type] } as React.CSSProperties}>
                    <span className="rl-type">{p.type}</span>
                    <a
                      className="rl-name"
                      href={pageOf('adversaries', p.a) ?? href.homebrew(c.id, p.slug, e.id)}
                    >
                      {p.a.name || 'Unnamed adversary'}
                      {p.a.homebrew && <small> HB</small>}
                      {p.tier !== e.tier && <small> T{p.tier}</small>}
                    </a>
                    <span className="rl-count">
                      <Button native size="sm">
                        <button
                          type="button"
                          className="x"
                          aria-label={`One fewer ${p.a.name}`}
                          onClick={() =>
                            setCount(p.slug, p.count - (p.type === 'Minion' ? e.partySize : 1))
                          }
                        >
                          −
                        </button>
                      </Button>
                      <b>{p.count}</b>
                      <Button native size="sm">
                        <button
                          type="button"
                          className="x"
                          aria-label={`One more ${p.a.name}`}
                          onClick={() => add(p.a)}
                        >
                          +
                        </button>
                      </Button>
                    </span>
                    <Calc
                      className="rl-cost"
                      end
                      lines={
                        p.type === 'Minion'
                          ? [`${p.count} Minions in groups of ${e.partySize}`, '1 BP a group']
                          : [`${p.count} × ${BP_COST[p.type]} BP (${p.type})`]
                      }
                      total={lineCost(p.type, p.count, e.partySize)}
                    >
                      {lineCost(p.type, p.count, e.partySize)}
                    </Calc>
                  </li>
                ))}
              </ul>
            )}
            {b.left < 0 && (
              <p className="enc-warn">
                {-b.left} BP over budget
                {heavy && b.left === -1 && ', because the +1 above no longer applies'}. Drop an
                adversary, or accept a harder fight.
              </p>
            )}
            {higher.length > 0 && (
              <p className="enc-warn soft">
                {higher.map(p => p.a.name).join(', ')} {higher.length === 1 ? 'is' : 'are'} from a
                higher tier. The SRD says to adjust their stats for the party (SRD p.93).
              </p>
            )}
          </Panel>

          <Panel
            title="Scene · Fear to spend"
            aside={INTENSITY.find(i => i.key === e.intensity)?.fear}
          >
            <div className="seg wrap">
              {INTENSITY.map(i => (
                <Button native key={i.key}>
                  <button
                    type="button"
                    aria-pressed={e.intensity === i.key}
                    className={e.intensity === i.key ? 'on' : ''}
                    onClick={() => patch({ intensity: i.key })}
                    title={`Spend ${i.fear} Fear (SRD p.88)`}
                  >
                    {i.label}
                  </button>
                </Button>
              ))}
            </div>
          </Panel>

          <Panel title="Environment">
            <select
              className="env-pick"
              value={e.environment ?? ''}
              aria-label="Environment"
              onChange={ev => patch({ environment: ev.target.value || null })}
            >
              <option value="">No environment</option>
              {c.homebrew.environments.length > 0 && (
                <optgroup label="Homebrew">
                  {c.homebrew.environments.map(x => (
                    <option key={x.slug} value={x.slug}>
                      {x.name || 'Unnamed environment'} (Tier {x.tier} {x.type})
                    </option>
                  ))}
                </optgroup>
              )}
              {[1, 2, 3, 4].map(t => (
                <optgroup key={t} label={`Tier ${t}`}>
                  {ENVIRONMENTS.filter(x => x.tier === t).map(x => (
                    <option key={x.slug} value={x.slug}>
                      {x.name} ({x.type})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {env && <EnvironmentCard e={env} shut />}
          </Panel>

          <Panel title="Notes">
            <textarea
              className="camp-notes"
              value={e.notes}
              placeholder="Objective, terrain, what the adversaries want"
              aria-label="Encounter notes"
              onChange={ev => patch({ notes: ev.target.value })}
            />
          </Panel>
          <Button native>
            <button type="button" className="btn ghost enc-delete" onClick={remove}>
              Delete encounter
            </button>
          </Button>
        </section>
      </div>
    </div>
  )
}

function Stepper({
  label,
  sub,
  value,
  min,
  max,
  onChange
}: {
  label: string
  sub?: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <div className="bubble stepper">
      <span className="bubble-num">{value}</span>
      <span className="bubble-label">
        {label}
        {sub && <small>{sub}</small>}
      </span>
      <span className="step-btns">
        <Button native>
          <button
            type="button"
            aria-label={`More ${label}`}
            disabled={value >= max}
            onClick={() => onChange(value + 1)}
          >
            ▴
          </button>
        </Button>
        <Button native>
          <button
            type="button"
            aria-label={`Fewer ${label}`}
            disabled={value <= min}
            onClick={() => onChange(value - 1)}
          >
            ▾
          </button>
        </Button>
      </span>
    </div>
  )
}

/** One squircle cell per Battle Point: gold spent, plum outline open, red over. */
function BpBar({ spent, total }: { spent: number; total: number }) {
  const n = Math.max(spent, total)
  return (
    <div className="bp-bar" role="img" aria-label={`${spent} of ${total} Battle Points spent`}>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={i >= total ? 'over' : i < spent ? 'on' : ''} />
      ))}
    </div>
  )
}

type From = 'all' | 'srd' | 'homebrew'

function Browser({ c, e, onAdd }: { c: Campaign; e: Encounter; onAdd: (a: Adversary) => void }) {
  const [tier, setTier] = useState<number | 'all'>(e.tier)
  const [types, setTypes] = useState<AdversaryType[]>([])
  const [q, setQ] = useState('')
  const [from, setFrom] = useState<From>('all')
  const [open, setOpen] = useState<string | null>(null)
  const mine = c.homebrew.adversaries
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    // The campaign's own come first: they are why the GM is here.
    const pool: Adversary[] =
      from === 'srd' ? ADVERSARIES : from === 'homebrew' ? mine : [...mine, ...ADVERSARIES]
    return pool.filter(
      a =>
        (tier === 'all' || a.tier === tier) &&
        (!types.length || types.includes(a.type)) &&
        (!needle ||
          a.name.toLowerCase().includes(needle) ||
          a.description.toLowerCase().includes(needle))
    )
  }, [tier, types, q, from, mine])
  const inRoster = new Map(e.roster.map(l => [l.slug, l.count]))
  const toggle = (t: AdversaryType) =>
    setTypes(x => (x.includes(t) ? x.filter(y => y !== t) : [...x, t]))
  return (
    <>
      <Panel title="Adversaries" aside={`${list.length} shown`}>
        <div className="filters">
          <input
            type="search"
            value={q}
            placeholder="Search adversaries"
            aria-label="Search adversaries"
            onChange={ev => setQ(ev.target.value)}
          />
          {mine.length > 0 && (
            <div className="seg">
              {(
                [
                  ['all', 'All'],
                  ['srd', 'SRD'],
                  ['homebrew', 'Homebrew']
                ] as const
              ).map(([k, label]) => (
                <Button native key={k}>
                  <button
                    type="button"
                    aria-pressed={from === k}
                    className={from === k ? 'on' : ''}
                    onClick={() => setFrom(k)}
                  >
                    {label}
                  </button>
                </Button>
              ))}
            </div>
          )}
          <div className="seg">
            {(['all', 1, 2, 3, 4] as const).map(t => (
              <Button native key={t}>
                <button
                  type="button"
                  aria-pressed={tier === t}
                  className={tier === t ? 'on' : ''}
                  onClick={() => setTier(t)}
                >
                  {t === 'all' ? 'All' : `T${t}`}
                </button>
              </Button>
            ))}
          </div>
        </div>
        <div className="type-chips">
          {TYPES.map(t => (
            <Button native key={t}>
              <button
                type="button"
                aria-pressed={types.includes(t)}
                className={`type-chip${types.includes(t) ? ' on' : ''}`}
                style={{ '--c': TYPE_COLOR[t] } as React.CSSProperties}
                title={`${TYPE_NOTES[t]} ${t === 'Minion' ? '1 BP per group the size of the party.' : `${BP_COST[t]} BP each.`}`}
                onClick={() => toggle(t)}
              >
                {t}
                <small>{BP_COST[t]}</small>
              </button>
            </Button>
          ))}
        </div>
      </Panel>
      {types.length > 0 && (
        <p className="enc-help">
          {types.map(t => (
            <span key={t}>
              <b>{t}:</b> {TYPE_NOTES[t]}{' '}
            </span>
          ))}
        </p>
      )}
      <div className="adv-list masonry">
        {list.map(a => (
          <AdversaryCard
            key={a.slug}
            a={a}
            partySize={e.partySize}
            shut={open !== a.slug}
            fold={() => setOpen(x => (x === a.slug ? null : a.slug))}
            foot={
              a.homebrew ? (
                <a className="mini" href={href.homebrew(c.id, a.slug, e.id)}>
                  Edit
                </a>
              ) : undefined
            }
            action={
              <Button native size="sm">
                <button
                  type="button"
                  className="pcard-use mini"
                  onClick={() => onAdd(a)}
                  aria-label={`Add ${a.name}`}
                >
                  {inRoster.get(a.slug) ? `Add · ${inRoster.get(a.slug)}` : 'Add'}
                </button>
              </Button>
            }
          />
        ))}
        {list.length === 0 && <p className="camp-empty static">No adversaries match.</p>}
        <Button native>
          <button
            type="button"
            className="camp-empty"
            onClick={() => {
              const slug = addHomebrew(c.id, 'adversary', tier === 'all' ? e.tier : tier)
              navigate(href.homebrew(c.id, slug, e.id))
            }}
          >
            Write your own adversary
          </button>
        </Button>
      </div>
    </>
  )
}
