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
import { useEffect, useRef, useState } from 'react'
import type { Advantage } from '../builder/rolls'
import { useCharacters } from '../builder/store'
import { usePrinting } from '../builder/usePrinting'
import { dropUndo, offerUndo } from '../lib/undo'
import { Countdowns } from './CampaignNotes'
import { type Campaign, type Combatant, type Encounter, MAX_FEAR } from './campaign'
import { findAdversary, findEnvironment } from './data'
import { INTENSITY } from './encounter'
import { Fighter } from './Fighter'
import { isDown, setTable, withOneMore } from './fight'
import { CampaignStopSign, useSeats } from './LiveTable'
import { Bubble, EnvironmentCard, FearTrack, Head } from './parts'
import { resolve } from './party'
import { GmRolls } from './RollFeed'
import { RunParty } from './RunParty'
import { RunTools } from './RunTools'
import { href, updateCampaign } from './store'

/** "bear-2" and "giant-rat-g" are a Bear and the Giant Rats. */
const findSlug = (key = '') => key.replace(/-[^-]+$/, '')

export default function RunView({ c, e }: { c: Campaign; e: Encounter }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const env = findEnvironment(e.environment, c.homebrew)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [envShut, setEnvShut] = useState(true)
  /** On paper every stat block is open. */
  const printing = usePrinting() !== null
  /** Advantage or disadvantage for the GM's next d20. */
  const [how, setHow] = useState<Advantage>(null)
  const intensity = INTENSITY.find(i => i.key === e.intensity)

  const setE = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, x => ({
      ...x,
      encounters: x.encounters.map(y => (y.id === e.id ? change(y) : y))
    }))
  const table = e.table.length ? e.table : setTable(c, e)
  const setC = (key: string, p: Partial<Combatant>) => {
    dropUndo()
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
    offerUndo('Every mark is cleared', () =>
      setE(x => ({ ...x, status: 'done', table: setTable(c, x, was) }))
    )
  }
  /** A Hit Point or Stress mark, said with a way back: a stray tap can clear a whole track. */
  const mark = (t: Combatant, name: string, p: Partial<Combatant>) => {
    const was = e.status
    setC(t.key, p)
    for (const key of ['hp', 'stress'] as const) {
      const n = p[key]
      if (n === undefined || n === t[key]) continue
      offerUndo(`${name}, ${key === 'hp' ? 'Hit Points' : 'Stress'}: ${t[key]} to ${n}`, () =>
        setE(x => ({
          ...x,
          // Only the mark goes back: a fight ended before or since stays ended.
          status: was === 'done' ? was : x.status,
          table: x.table.map(y => (y.key === t.key && y[key] === n ? { ...y, [key]: t[key] } : y))
        }))
      )
    }
  }
  // Someone who joins the fight is brought into view: they can land below the fold.
  const grid = useRef<HTMLDivElement>(null)
  const [joined, setJoined] = useState<string | null>(null)
  useEffect(() => {
    if (!joined) return
    setJoined(null)
    const cards = [...(grid.current?.querySelectorAll<HTMLElement>('.run-card') ?? [])]
    const mine = cards.filter(x => findSlug(x.dataset.key) === joined)
    // The masonry places a new card a frame later.
    requestAnimationFrame(() => mine.at(-1)?.scrollIntoView({ block: 'nearest' }))
  }, [joined])

  // In the bar on a wide screen; on a phone in the Scene tab, so the fight has the room.
  const acts = (
    <>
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
    </>
  )

  return (
    <Live
      className={`camp run${env && !envShut ? ' env-open' : ''}`}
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
            onChange={fear => updateCampaign(c.id, x => ({ ...x, fear }))}
          />
        </div>
        <Bubble value={standing} label="Standing" sub={`of ${table.length}`} />
        <CampaignStopSign c={c} />
        <div className="run-acts">{acts}</div>
      </header>

      {pcs.length > 0 && <RunParty c={c} e={e} pcs={pcs} />}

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
          onAdd={a => {
            dropUndo()
            setE(x => withOneMore(c, x.table.length ? x : { ...x, table }, a))
            setJoined(a.slug)
          }}
        />
        <div className="run-grid masonry" ref={grid}>
          {table.map(t => {
            const a = findAdversary(t.slug, c.homebrew)
            if (!a) return null
            const several = table.filter(x => x.slug === t.slug).length > 1
            const name =
              a.type === 'Minion'
                ? `${a.name} ×${t.size}`
                : several
                  ? `${a.name} ${t.key.split('-').pop()}`
                  : a.name || 'Unnamed adversary'
            return (
              <Fighter
                key={t.key}
                a={a}
                t={t}
                e={e}
                name={name}
                open={!!open[t.key] || printing}
                how={how}
                onRolled={() => setHow(null)}
                onFold={() => setOpen(o => ({ ...o, [t.key]: !o[t.key] }))}
                set={p => mark(t, name, p)}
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
            <EnvironmentCard e={env} shut={envShut && !printing} fold={() => setEnvShut(x => !x)} />
          </section>
        )}
        <section className="run-countdowns" aria-label="Countdowns">
          <Head aside={c.countdowns.length || undefined}>Countdowns</Head>
          <Countdowns c={c} compact />
        </section>
        <GmRolls c={c} />
        {e.notes && (
          <section className="run-notes-cell" aria-label="Notes">
            <Head>Notes</Head>
            <p className="run-notes">{e.notes}</p>
          </section>
        )}
        <div className="run-acts in-scene">{acts}</div>
      </div>
    </Live>
  )
}
