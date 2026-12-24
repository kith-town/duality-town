/**
 * An encounter, `/campaigns/g/<id>/e/<eid>/`. On the dark half its make-up: whom it is for, its
 * Battle Points, and who is in it so far. The light half has two tabs: the fight to run it from, with
 * the stat block of everyone in it and the scene around them, and the adversaries to add. On a phone
 * the numbers are in the row under the tabs (`builder/PhoneTop.tsx`).
 */

import { focusWords, keepPlace } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { say } from 'kithtown/ui/say'
import { type MouseEvent, useState } from 'react'
import { Halves, PageName } from '../builder/Halves'
import { Note } from '../builder/Note'
import { Part } from '../builder/Part'
import { PHONE, PhoneTop } from '../builder/PhoneTop'
import { useCharacters } from '../builder/store'
import { Facets } from '../lib/Facets'
import { navigate } from '../lib/router'
import { offerUndo, putBack } from '../lib/undo'
import { useMedia } from '../lib/useMedia'
import { AdversaryList, findOf } from './AdversaryList'
import type { Campaign, Encounter } from './campaign'
import { ENVIRONMENTS, findEnvironment } from './data'
import { Adjust, Dial, EncounterRow, Points } from './EncounterPoints'
import { BP_COST, budget, HEAVY, INTENSITY, lineCost } from './encounter'
import { picksOf, withCount, withOneMore } from './fight'
import { useSeats } from './LiveTable'
import { Named } from './Named'
import { counted, EntryOptions } from './parts'
import { partyTier, resolve } from './party'
import { AdversaryCard, blockOf, EnvironmentCard } from './StatBlocks'
import { ENCOUNTER_TABS, type EncounterTab, href, updateCampaign } from './store'

const TAB_NAMES: Record<EncounterTab, string> = { fight: 'The fight', add: 'Add adversaries' }

const LEVELS = ['', 'Level 1', 'Levels 2–4', 'Levels 5–7', 'Levels 8–10']

type Patch = (p: Partial<Encounter>) => void

export default function EncounterView({
  c,
  e,
  tab: asked
}: {
  c: Campaign
  e: Encounter
  /** The one its address names. */
  tab: EncounterTab | null
}) {
  // As it was opened: the first adversary added does not take the list away.
  const [first] = useState<EncounterTab>(e.roster.length ? 'fight' : 'add')
  const tab = asked ?? first
  const phone = useMedia(PHONE)
  const set = (change: (e: Encounter) => Encounter) =>
    updateCampaign(c.id, x => ({
      ...x,
      encounters: x.encounters.map(y => (y.id === e.id ? change(y) : y))
    }))
  const patch: Patch = p => set(x => ({ ...x, ...p }))

  const picks = picksOf(c, e)
  const b = budget(e.partySize, e.tier, picks, e.choices)

  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map(m => resolve(m, characters, seats))
  const party = { partySize: pcs.length, tier: partyTier(c, pcs) }
  // One marked done, from when fights were run here, keeps the party it was fought with.
  const stale =
    pcs.length > 0 &&
    e.status !== 'done' &&
    (party.partySize !== e.partySize || party.tier !== e.tier)

  const back = { href: href.campaign(c.id), label: c.name || 'The campaign' }
  const heading = (
    <Named
      name={e.name.trim() || 'Untitled encounter'}
      edit="Edit the encounter’s name"
      line={phone && <p>{c.name.trim() || 'Untitled campaign'}</p>}
    >
      <label className="wide">
        Encounter name
        <input value={e.name} onChange={ev => patch({ name: ev.target.value })} />
      </label>
    </Named>
  )
  const links = ENCOUNTER_TABS.map(t => ({
    key: t,
    href: `${href.encounter(c.id, e.id, t)}${t === 'add' ? findOf(e.id) : ''}`,
    here: t === tab,
    children: TAB_NAMES[t]
  }))
  const dials = {
    PCs: (
      <Dial
        name="PCs"
        value={e.partySize}
        max={8}
        less="One PC fewer"
        more="One more PC"
        onChange={partySize => patch({ partySize })}
      />
    ),
    Tier: (
      <Dial
        name="Tier"
        says={LEVELS[e.tier]}
        value={e.tier}
        max={4}
        less="A lower tier"
        more="A higher tier"
        onChange={tier => patch({ tier })}
      />
    )
  }
  const points = (
    <>
      <Points b={b} heavy={picks.some(p => HEAVY.includes(p.type))} />
      <Adjust b={b} e={e} patch={patch} />
    </>
  )
  const changed = stale && (
    <p className="notice enc-stale">
      Your party is now {counted(party.partySize, 'PC')} at Tier {party.tier}.{' '}
      <Button native size="sm">
        <button type="button" className="mini" onClick={() => patch(party)}>
          Use these
        </button>
      </Button>
    </p>
  )
  /** To someone's block, from their name in the list. */
  const toBlock = (ev: MouseEvent, slug: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
    ev.preventDefault()
    if (tab !== 'fight') navigate(href.encounter(c.id, e.id, 'fight'))
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const block = document.getElementById(blockOf(slug))
        block?.scrollIntoView({ block: 'start' })
        focusWords(block?.querySelector('h3'))
      })
    )
  }
  const fight = <InThisFight c={c} e={e} set={set} toBlock={toBlock} />

  return (
    <>
      {phone && (
        <PhoneTop back={back} name={heading} label="Encounter" tabs={links}>
          <EncounterRow e={e} b={b} dials={dials} points={points} />
        </PhoneTop>
      )}
      <Halves
        className={
          phone ? `camp enc under-ph${tab === 'fight' || stale ? '' : ' light-only'}` : 'camp enc'
        }
        side={
          phone ? (
            <>
              {changed}
              {tab === 'fight' && fight}
            </>
          ) : (
            <>
              <PageName back={back} heading={heading} />
              <div className="dials">
                {dials.PCs}
                {dials.Tier}
              </div>
              {changed}
              {points}
              {fight}
            </>
          )
        }
      >
        {!phone && (
          <div className="sheet-bar">
            <nav className="sheet-tabs" aria-label="Encounter">
              {links.map(l => (
                <a key={l.key} href={l.href} aria-current={l.here ? 'page' : undefined}>
                  {l.children}
                </a>
              ))}
            </nav>
          </div>
        )}
        {tab === 'fight' ? (
          <Fight c={c} e={e} patch={patch} />
        ) : (
          <AdversaryList
            c={c}
            e={e}
            onAdd={a => {
              set(x => withOneMore(c, x, a))
              say(`${a.name} added`)
            }}
          />
        )}
      </Halves>
    </>
  )
}

/** Who is in it so far, how many of each and what they cost. */
function InThisFight({
  c,
  e,
  set,
  toBlock
}: {
  c: Campaign
  e: Encounter
  set: (change: (e: Encounter) => Encounter) => void
  toBlock: (ev: MouseEvent, slug: string) => void
}) {
  const picks = picksOf(c, e)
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
                  <a
                    href={`${href.encounter(c.id, e.id, 'fight')}#${blockOf(p.slug)}`}
                    onClick={ev => toBlock(ev, p.slug)}
                  >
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
                    onClick={ev => {
                      keepPlace(ev.currentTarget)
                      set(x =>
                        withCount(c, x, p.slug, p.count - (p.type === 'Minion' ? e.partySize : 1))
                      )
                    }}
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
      {higher.length > 0 && (
        <p className="says">
          {higher.map(p => p.a.name).join(', ')} {higher.length === 1 ? 'is' : 'are'} from a higher
          tier. The SRD says to adjust their stats for the party (SRD p.93).
        </p>
      )}
    </section>
  )
}

/**
 * All it takes to run it: the stat block of everyone in it, and beside them how much Fear the scene is
 * worth, where it is, and the GM's own notes.
 */
function Fight({ c, e, patch }: { c: Campaign; e: Encounter; patch: Patch }) {
  const env = findEnvironment(e.environment, c.homebrew)
  const picks = picksOf(c, e)
  const remove = () => {
    const at = c.encounters.findIndex(x => x.id === e.id)
    navigate(href.campaign(c.id))
    updateCampaign(c.id, x => ({ ...x, encounters: x.encounters.filter(y => y.id !== e.id) }))
    offerUndo(`Deleted ${e.name || 'the encounter'}`, () =>
      updateCampaign(c.id, x => ({ ...x, encounters: putBack(x.encounters, e, at) }))
    )
  }
  return (
    <div className="pane-body two fight">
      <section className="foes" aria-label="Stat blocks">
        {picks.length === 0 ? (
          <>
            <p className="says">
              Nobody is in this fight yet. The stat block of everyone you add is here.
            </p>
            <a className="btn" href={`${href.encounter(c.id, e.id, 'add')}${findOf(e.id)}`}>
              Add adversaries
            </a>
          </>
        ) : (
          picks.map(p => (
            <AdversaryCard
              key={p.slug}
              a={p.a}
              count={p.count}
              edit={href.homebrew(c.id, p.slug, e.id)}
            />
          ))
        )}
      </section>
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
          <Facets label="What sort of scene">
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
          </Facets>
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
        <Part name="Notes">
          <textarea
            className="notes"
            value={e.notes}
            placeholder="Objective, terrain, what the adversaries want"
            aria-label="Encounter notes"
            onChange={ev => patch({ notes: ev.target.value })}
          />
        </Part>
        <button type="button" className="lnk del" onClick={remove}>
          Delete encounter
        </button>
      </div>
    </div>
  )
}
