/**
 * Running an encounter from one screen: Fear, the party's defences, each
 * adversary's HP and Stress, the environment, countdowns.
 *
 * The kit's live dashboard (`st-live`) lays it out: the bar on top, the
 * adversaries in the main area, the party in the column to its right, the
 * environment, countdowns and notes side by side in the row under both; on
 * a phone those are three tabs: Adversaries, Party, Scene. It fills the
 * window below its top, the site's footer under it.
 */

import { Button } from 'kithtown/ui/react/button'
import { Live } from 'kithtown/ui/react/live'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Track } from '../builder/marks'
import { useCharacters } from '../builder/store'
import { navigate } from '../lib/router'
import { Countdowns } from './CampaignNotes'
import { type Campaign, type Combatant, type Encounter, MAX_FEAR } from './campaign'
import { findAdversary, findEnvironment, TYPE_COLOR } from './data'
import { setTable } from './EncounterView'
import { INTENSITY } from './encounter'
import { useSeats } from './LiveTable'
import { AdversaryCard, Bubble, EnvironmentCard, FearTrack, Head } from './parts'
import { resolve } from './party'
import { href, updateCampaign } from './store'

export default function RunView({ c, e }: { c: Campaign; e: Encounter }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map((m) => resolve(m, characters, seats))
  const env = findEnvironment(e.environment, c.homebrew)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [envShut, setEnvShut] = useState(true)
  /** Printing (the button or the browser's own Print): every stat block opens for the paper. */
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  const intensity = INTENSITY.find((i) => i.key === e.intensity)

  const setE = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, (x) => ({
      ...x,
      encounters: x.encounters.map((y) => (y.id === e.id ? change(y) : y)),
    }))
  const table = e.table.length ? e.table : setTable(c, e)
  const setC = (key: string, p: Partial<Combatant>) =>
    setE((x) => ({
      ...x,
      status: 'running',
      table: (x.table.length ? x.table : table).map((t) => (t.key === key ? { ...t, ...p } : t)),
    }))

  const standing = table.filter((t) => {
    const a = findAdversary(t.slug, c.homebrew)
    const max = t.size > 1 || a?.type === 'Minion' ? t.size : (a?.hp ?? 0)
    return max === 0 || t.hp < max
  }).length

  return (
    <Live
      className="camp run"
      mainLabel="Adversaries"
      sideLabel="Party"
      bottomLabel="Scene"
      tabsLabel="Encounter"
    >
      <header slot="bar" className="camp-bar">
        <a className="camp-back" href={href.encounter(c.id, e.id)} aria-label="Back to the builder">
          ‹
        </a>
        <div className="camp-bar-name">
          <span className="camp-name static">{e.name || 'Encounter'}</span>
          <span className="camp-pitch-static">
            {c.name || 'Untitled campaign'} · {intensity?.label} scene, spend {intensity?.fear} Fear
          </span>
        </div>
        <div className="run-fear">
          <span className="run-fear-label">
            Fear <b>{c.fear}</b>/{MAX_FEAR}
          </span>
          <FearTrack
            value={c.fear}
            onChange={(fear) => updateCampaign(c.id, (x) => ({ ...x, fear }))}
          />
        </div>
        <Bubble value={standing} label="Standing" sub={`of ${table.length}`} />
        <Button native variant="quiet">
          <button type="button" className="btn ghost run-print" onClick={() => window.print()}>
            Print stat blocks
          </button>
        </Button>
        <Button native>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setE((x) => ({ ...x, status: 'done' }))
              navigate(href.campaign(c.id))
            }}
          >
            End
          </button>
        </Button>
      </header>

      {pcs.length > 0 && (
        <section slot="side" className="run-party" aria-label="Party" data-live-tab="Party">
          {pcs.map((p) => (
            <div key={p.member.id} className="run-pc">
              <div className="run-pc-head">
                <b>{p.name}</b>
                {p.evasion !== undefined ? (
                  <span title="Evasion: an attack roll that meets it hits">
                    Evasion <b>{p.evasion}</b>
                  </span>
                ) : (
                  <span>Level {p.level}</span>
                )}
                {p.major !== undefined && (
                  <span title="Damage thresholds: Major / Severe">
                    Thresholds{' '}
                    <b>
                      {p.major}/{p.severe}
                    </b>
                  </span>
                )}
              </div>
              {p.hp && (
                <div className="run-track">
                  <span>HP</span>
                  <Track kind="hp" label="HP" value={p.hp.value} max={p.hp.max} />
                </div>
              )}
              {p.stress && (
                <div className="run-track">
                  <span>Stress</span>
                  <Track kind="stress" label="Stress" value={p.stress.value} max={p.stress.max} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="run-table" aria-label="Adversaries" data-live-tab="Adversaries">
        <Head>Adversaries</Head>
        <div className="run-grid masonry">
          {table.map((t) => {
            const a = findAdversary(t.slug, c.homebrew)
            if (!a) return null
            const minion = a.type === 'Minion'
            const hpMax = minion ? t.size : (a.hp ?? 0)
            const down = hpMax > 0 && t.hp >= hpMax
            const n = table.filter((x) => x.slug === t.slug).length
            return (
              <div
                key={t.key}
                className={`run-card${down ? ' down' : ''}`}
                style={{ '--c': TYPE_COLOR[a.type] } as React.CSSProperties}
              >
                <AdversaryCard
                  a={
                    minion
                      ? { ...a, name: `${a.name} ×${t.size}` }
                      : n > 1
                        ? { ...a, name: `${a.name} ${t.key.split('-').pop()}` }
                        : a
                  }
                  partySize={e.partySize}
                  short
                  shut={!open[t.key] && !printing}
                  fold={() => setOpen((o) => ({ ...o, [t.key]: !o[t.key] }))}
                />
                <div className="run-tracks">
                  {hpMax > 0 && (
                    <div className="run-track">
                      <span>{minion ? 'Defeated' : 'HP'}</span>
                      <Track
                        kind="hp"
                        label={minion ? 'Minions defeated' : 'Hit Points'}
                        value={t.hp}
                        max={hpMax}
                        onChange={(hp) => setC(t.key, { hp })}
                      />
                    </div>
                  )}
                  {!!a.stress && (
                    <div className="run-track">
                      <span>Stress</span>
                      <Track
                        kind="stress"
                        label="Stress"
                        value={t.stress}
                        max={a.stress}
                        onChange={(stress) => setC(t.key, { stress })}
                      />
                    </div>
                  )}
                  <p className="run-line">
                    <b>Diff {a.difficulty}</b> · {a.thresholds.major ?? '–'}/
                    {a.thresholds.severe ?? '–'} · <b>ATK {a.attack.modifier}</b> {a.attack.damage}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
        {table.length === 0 && (
          <p className="camp-empty static">
            No adversaries yet. <a href={href.encounter(c.id, e.id)}>Build the encounter</a>
          </p>
        )}
      </section>
      {/* The scene: on a desk the row's cells, side by side; on a phone one tab. */}
      <div slot="bottom" className="run-scene" data-st-live-cells="" data-live-tab="Scene">
        {env && (
          <section className="run-env" aria-label="Environment">
            <Head>Environment</Head>
            <EnvironmentCard
              e={env}
              shut={envShut && !printing}
              fold={() => setEnvShut((x) => !x)}
            />
          </section>
        )}
        <section className="run-countdowns" aria-label="Countdowns">
          <Head aside={c.countdowns.length || undefined}>Countdowns</Head>
          <Countdowns c={c} compact />
        </section>
        {e.notes && (
          <section className="run-notes-cell" aria-label="Notes">
            <Head>Notes</Head>
            <p className="run-notes">{e.notes}</p>
          </section>
        )}
      </div>
    </Live>
  )
}
