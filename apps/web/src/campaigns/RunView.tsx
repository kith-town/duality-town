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
import type { Advantage } from '../builder/rolls'
import { useCharacters } from '../builder/store'
import { type Toast, UndoToast } from '../builder/UndoToast'
import { Countdowns } from './CampaignNotes'
import { type Campaign, type Combatant, type Encounter, MAX_FEAR } from './campaign'
import { findAdversary, findEnvironment } from './data'
import { INTENSITY } from './encounter'
import { Fighter } from './Fighter'
import { isDown, setTable, withOneMore } from './fight'
import { useSeats } from './LiveTable'
import { Bubble, EnvironmentCard, FearTrack, Head } from './parts'
import { resolve } from './party'
import { RunParty } from './RunParty'
import { RunTools } from './RunTools'
import { href, updateCampaign } from './store'

export default function RunView({ c, e }: { c: Campaign; e: Encounter }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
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
  /** Advantage or disadvantage for the GM's next d20. */
  const [how, setHow] = useState<Advantage>(null)
  /** What Start over cleared, for its Undo. */
  const [cleared, setCleared] = useState<{ table: Combatant[]; toast: Toast } | null>(null)
  const intensity = INTENSITY.find(i => i.key === e.intensity)

  const setE = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, x => ({
      ...x,
      encounters: x.encounters.map(y => (y.id === e.id ? change(y) : y))
    }))
  const table = e.table.length ? e.table : setTable(c, e)
  const setC = (key: string, p: Partial<Combatant>) => {
    setCleared(null)
    setE(x => ({
      ...x,
      status: 'running',
      table: (x.table.length ? x.table : table).map(t => (t.key === key ? { ...t, ...p } : t))
    }))
  }

  const standing = table.filter(t => !isDown(findAdversary(t.slug, c.homebrew), t)).length
  const ended = e.status === 'done'
  const startOver = () => {
    const was = e.table
    setE(x => ({ ...x, status: 'running', table: setTable(c, x) }))
    setCleared({ table: was, toast: { text: 'Every mark is cleared', n: Date.now() } })
  }

  return (
    <>
      <Live
        className={`camp run${env && !envShut ? ' env-open' : ''}`}
        mainLabel="Adversaries"
        sideLabel="Party"
        bottomLabel="Scene"
        tabsLabel="Encounter"
      >
        <header slot="bar" className="camp-bar">
          <a
            className="camp-back"
            href={href.encounter(c.id, e.id)}
            aria-label="Back to the builder"
          >
            ‹
          </a>
          <div className="camp-bar-name">
            <span className="camp-name static">{e.name || 'Encounter'}</span>
            <span className="camp-pitch-static">
              {c.name || 'Untitled campaign'} · {intensity?.label} scene, spend {intensity?.fear}{' '}
              Fear
            </span>
          </div>
          <div className="run-fear">
            <span className="run-fear-label">
              Fear <b>{c.fear}</b>/{MAX_FEAR}
            </span>
            <FearTrack
              value={c.fear}
              onChange={fear => updateCampaign(c.id, x => ({ ...x, fear }))}
            />
          </div>
          <Bubble value={standing} label="Standing" sub={`of ${table.length}`} />
          <Button native variant="quiet">
            <button type="button" className="btn ghost run-print" onClick={() => window.print()}>
              Print stat blocks
            </button>
          </Button>
          {ended ? (
            <>
              <Button native>
                <button type="button" className="btn" onClick={startOver}>
                  Start over
                </button>
              </Button>
              <Button native>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setE(x => ({ ...x, status: 'running' }))}
                >
                  Reopen
                </button>
              </Button>
            </>
          ) : (
            <Button native>
              <button
                type="button"
                className="btn"
                onClick={() => setE(x => ({ ...x, status: 'done' }))}
              >
                End
              </button>
            </Button>
          )}
        </header>

        {pcs.length > 0 && <RunParty c={c} pcs={pcs} />}

        <section className="run-table" aria-label="Adversaries" data-live-tab="Adversaries">
          <Head>Adversaries</Head>
          {ended && (
            <p className="run-ended" role="status">
              This fight has ended. Its marks are kept.{' '}
              <a href={href.campaign(c.id)}>Back to the campaign</a>
            </p>
          )}
          <RunTools
            c={c}
            how={how}
            setHow={setHow}
            onAdd={a => setE(x => withOneMore(c, x.table.length ? x : { ...x, table }, a))}
          />
          <div className="run-grid masonry">
            {table.map(t => {
              const a = findAdversary(t.slug, c.homebrew)
              if (!a) return null
              const several = table.filter(x => x.slug === t.slug).length > 1
              return (
                <Fighter
                  key={t.key}
                  a={a}
                  t={t}
                  e={e}
                  name={
                    a.type === 'Minion'
                      ? `${a.name} ×${t.size}`
                      : several
                        ? `${a.name} ${t.key.split('-').pop()}`
                        : a.name || 'Unnamed adversary'
                  }
                  open={!!open[t.key] || printing}
                  how={how}
                  onRolled={() => setHow(null)}
                  onFold={() => setOpen(o => ({ ...o, [t.key]: !o[t.key] }))}
                  set={p => setC(t.key, p)}
                />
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
                fold={() => setEnvShut(x => !x)}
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
      <UndoToast
        toast={cleared?.toast ?? null}
        onUndo={() => {
          if (cleared) setE(x => ({ ...x, status: 'done', table: setTable(c, x, cleared.table) }))
          setCleared(null)
        }}
        onClose={() => setCleared(null)}
      />
    </>
  )
}
