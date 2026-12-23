/**
 * Running an encounter from one screen, in the site's two halves (styles/halves.css). The dark half is
 * the campaign's own, with what is marked at the table: Fear, the countdowns, and the party with their
 * defences. The light half is the fight: each adversary with its marks and its attack, over the scene
 * around it (the environment, the players' rolls, the GM's notes).
 *
 * The kit's live dashboard (`st-live`) keeps it to the window: each part scrolls inside itself, with
 * the site's footer under it all. On a phone the name and Fear stay on top, and the rest is three
 * tabs: Adversaries, Party, Scene.
 */

import { Button } from 'kithtown/ui/react/button'
import { Live } from 'kithtown/ui/react/live'
import { useEffect, useRef, useState } from 'react'
import { PageName } from '../builder/Halves'
import { Part } from '../builder/Part'
import type { Advantage } from '../builder/rolls'
import { useCharacters } from '../builder/store'
import { usePrinting } from '../builder/usePrinting'
import { dropUndo, offerUndo } from '../lib/undo'
import { useMedia } from '../lib/useMedia'
import { Countdowns } from './Countdowns'
import type { Campaign, Combatant, Encounter } from './campaign'
import { type Adversary, findAdversary, findEnvironment, pageOf } from './data'
import { INTENSITY } from './encounter'
import { Fear } from './Fear'
import { Fighter } from './Fighter'
import { isDown, setTable, withOneMore } from './fight'
import { useSeats } from './LiveTable'
import { resolve } from './party'
import { GmRolls } from './RollFeed'
import { RunParty } from './RunParty'
import { RunTools } from './RunTools'
import { EnvironmentNumbers, EnvironmentWords, environmentKind, StatCard } from './StatBlocks'
import { href, updateCampaign } from './store'

/** What it is called on the table: numbered when there are several, counted when a group. */
function nameOf(a: Adversary, t: Combatant, table: Combatant[]): string {
  const name = a.name || 'Unnamed adversary'
  if (a.type === 'Minion') return `${name} ×${t.size}`
  const several = table.filter(x => x.slug === t.slug).length > 1
  return several ? `${name} ${t.key.split('-').pop()}` : name
}

export default function RunView({ c, e }: { c: Campaign; e: Encounter }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const env = findEnvironment(e.environment, c.homebrew)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [envOpen, setEnvOpen] = useState(false)
  /** On paper every stat block is open. */
  const printing = usePrinting() !== null
  /** Advantage or disadvantage for the GM's next d20. */
  const [how, setHow] = useState<Advantage>(null)
  const intensity = INTENSITY.find(i => i.key === e.intensity)
  // The two halves are side by side (`st-live` has its own measure): the dark one has the room.
  const wide = useMedia('(min-width: 64rem)')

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

  const fighters = table.flatMap(t => {
    const a = findAdversary(t.slug, c.homebrew)
    return a ? [{ t, a, name: nameOf(a, t, table) }] : []
  })
  const standing = fighters.filter(({ a, t }) => !isDown(a, t)).length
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
  const place = joined === null ? -1 : fighters.map(x => x.t.slug).lastIndexOf(joined)
  useEffect(() => {
    if (joined === null) return
    setJoined(null)
    const card = grid.current?.children[place]
    // The masonry places a new card a frame later.
    requestAnimationFrame(() => card?.scrollIntoView({ block: 'nearest' }))
  }, [joined, place])

  // Over the adversaries on a wide screen; on a phone in the Scene tab, so the fight has the room.
  const acts = (
    <>
      <a className="act" href={href.encounter(c.id, e.id)}>
        Edit encounter
      </a>
      <button type="button" className="act" onClick={() => window.print()}>
        Print stat blocks
      </button>
      {ended ? (
        <>
          <button type="button" className="act" onClick={startOver}>
            Start over
          </button>
          <Button native>
            <button
              type="button"
              className="go"
              onClick={() => setE(x => ({ ...x, status: 'running' }))}
            >
              Reopen
            </button>
          </Button>
        </>
      ) : (
        <button type="button" className="act" onClick={() => setE(x => ({ ...x, status: 'done' }))}>
          End
        </button>
      )}
    </>
  )

  return (
    <div className="halves camp run">
      <Live
        className={env && envOpen ? 'env-open' : ''}
        mainLabel="Adversaries"
        sideLabel="Party"
        bottomLabel="Scene"
        tabsLabel="Encounter"
      >
        <header slot="bar" className="half-dark">
          <PageName
            back={{ href: href.campaign(c.id), label: c.name || 'Untitled campaign' }}
            title={e.name || 'Encounter'}
          >
            {intensity && (
              <p>
                {intensity.label} scene, spend {intensity.fear} Fear
              </p>
            )}
          </PageName>
          <Fear value={c.fear} onChange={fear => updateCampaign(c.id, x => ({ ...x, fear }))} />
        </header>

        {(pcs.length > 0 || wide) && (
          <div slot="side" className="half-dark" data-live-tab="Party">
            {wide && <Countdowns c={c} />}
            {pcs.length > 0 && <RunParty c={c} e={e} pcs={pcs} />}
          </div>
        )}

        <section aria-label="Adversaries" data-live-tab="Adversaries">
          <div className="sheet-bar">
            <div className="part-head">
              <h2>Adversaries</h2>
              {fighters.length > 0 && (
                <span className="of">
                  {standing} of {fighters.length} standing
                </span>
              )}
            </div>
            <div className="acts">{acts}</div>
          </div>
          {ended && (
            <p className="notice" role="status">
              This fight has ended. Its marks are kept.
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
            {fighters.map(({ a, t, name }) => (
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
            ))}
          </div>
          {fighters.length === 0 && (
            <p className="says">
              No adversaries yet. Add one here, or{' '}
              <a href={href.encounter(c.id, e.id)}>build the encounter</a>.
            </p>
          )}
        </section>

        {/* The scene: on a desk the row's cells, side by side; on a phone one tab. */}
        <div slot="bottom" className="run-scene" data-st-live-cells="" data-live-tab="Scene">
          {env && (
            <Part
              name="Environment"
              act={
                <button
                  type="button"
                  className="lnk opens"
                  aria-expanded={envOpen}
                  onClick={() => setEnvOpen(x => !x)}
                >
                  Features
                </button>
              }
            >
              <StatCard
                name={env.name || 'Unnamed environment'}
                kind={environmentKind(env)}
                href={pageOf('environments', env)}
                page={env.homebrew ? undefined : env.source.page}
              >
                <EnvironmentNumbers e={env} />
                {(envOpen || printing) && <EnvironmentWords e={env} />}
              </StatCard>
            </Part>
          )}
          {!wide && <Countdowns c={c} />}
          <GmRolls c={c} />
          {e.notes && (
            <Part name="Notes">
              <p className="run-notes">{e.notes}</p>
            </Part>
          )}
          <div className="acts in-scene">{acts}</div>
        </div>
      </Live>
    </div>
  )
}
