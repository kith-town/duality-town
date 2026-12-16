/**
 * The Campaigns island: the GM's list of campaigns, a campaign's dashboard,
 * and its encounters, switched by the URL hash.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { cap } from '../builder/marks'
import { rollDamage } from '../builder/rolls'
import { useCharacters } from '../builder/store'
import BackupTools from '../components/BackupTools'
import { signIn } from '../lib/auth/session'
import { download, fileName, parseJson } from '../lib/backup'
import { navigate } from '../lib/router'
import { exportCampaigns, importCampaigns } from './backup'
import {
  type Campaign,
  clampFear,
  DOWNTIME,
  type Downtime,
  downtimeFear,
  MAX_FEAR,
  type Npc,
  newCountdown,
  newEncounter,
  type Session,
  uid,
} from './campaign'
import { findAdversary } from './data'
import EncounterView from './EncounterView'
import { budget, type CountdownKind, type Pick, tierOf } from './encounter'
import HomebrewView, { HomebrewList } from './HomebrewView'
import {
  GmSync,
  InvitePlayers,
  JoinedTables,
  JoinView,
  removeFromTable,
  StartSession,
  useCampaignTable,
  usePlayers,
  useSeats,
} from './LiveTable'
import { PartyCard } from './PartyCard'
import { Bubble, CountdownRow, FearTrack, Head } from './parts'
import { type Pc, partyLevel, partyTier, resolve } from './party'
import RulesView, { RulesList } from './RulesView'
import RunView from './RunView'
import { adopted } from './rulesets'
import { GmSeatSheet, TableSeatSheet } from './SeatSheet'
import {
  addCampaigns,
  createCampaign,
  deleteCampaign,
  href,
  updateCampaign,
  useCampaigns,
  useRoute,
} from './store'
import { type SyncStatus, useSyncStatus } from './sync'
import { TableView } from './TableView'

export default function CampaignsApp() {
  const campaigns = useCampaigns()
  const route = useRoute()
  // Read here, not in the list, so a campaign opened by its link syncs too.
  const sync = useSyncStatus()
  if (route.view === 'list') return <List campaigns={campaigns} sync={sync} />
  if (route.view === 'table') return <TableView id={route.table} />
  if (route.view === 'tablePc')
    return <TableSeatSheet table={route.table} account={route.account} page={route.page} />
  if (route.view === 'join') return <JoinView invite={route.invite} />
  const c = campaigns.find((x) => x.id === route.id)
  if (!c)
    return (
      <div className="camp-missing">
        <h1>Campaign not found</h1>
        <p>
          Campaigns are saved in the browser they were made in, or in your account once you sign in.{' '}
          <a href={href.list}>All campaigns</a>
        </p>
      </div>
    )
  if (route.view === 'campaign')
    return (
      <>
        <GmSync c={c} />
        <Dashboard c={c} />
      </>
    )
  if (route.view === 'pc') return <GmSeatSheet c={c} account={route.account} page={route.page} />
  if (route.view === 'rules')
    return (
      <>
        <GmSync c={c} />
        <RulesView c={c} />
      </>
    )
  if (route.view === 'homebrew') return <HomebrewView c={c} slug={route.slug} back={route.back} />
  const e = c.encounters.find((x) => x.id === route.eid)
  if (!e)
    return (
      <div className="camp-missing">
        <h1>Encounter not found</h1>
        <p>
          <a href={href.campaign(c.id)}>Back to {c.name || 'the campaign'}</a>
        </p>
      </div>
    )
  return (
    <>
      <GmSync c={c} />
      {route.view === 'run' ? <RunView c={c} e={e} /> : <EncounterView c={c} e={e} />}
    </>
  )
}

/** Points spent and available, for an encounter in a list. */
export function encounterBudget(c: Campaign, e: Campaign['encounters'][number]) {
  const picks: Pick[] = e.roster.flatMap((l) => {
    const a = findAdversary(l.slug, c.homebrew)
    return a ? [{ slug: l.slug, type: a.type, tier: a.tier, count: l.count }] : []
  })
  return budget(e.partySize, e.tier, picks, e.choices)
}

const WHERE: Record<SyncStatus, string> = {
  local: 'saved in this browser',
  syncing: 'saving to your account…',
  saved: 'saved to your account',
  failed: 'kept in this browser: your account could not be reached',
}

function List({ campaigns, sync }: { campaigns: Campaign[]; sync: SyncStatus }) {
  const characters = useCharacters()
  const [confirm, setConfirm] = useState<string | null>(null)
  const create = () => {
    navigate(href.campaign(createCampaign().id))
  }
  const importFile = (text: string) => {
    const ids = new Set(characters.map((x) => x.id))
    const { items, rejected } = importCampaigns(parseJson(text), uid, ids)
    addCampaigns(items)
    const added =
      items.length === 1
        ? `Added ${items[0]?.name || 'an untitled campaign'}`
        : `Added ${items.length} campaigns`
    return rejected ? `${added}; ${rejected} could not be read.` : `${added}.`
  }
  return (
    <div className="camp-list">
      <div className="title-row">
        <h1>Campaigns</h1>
        <p className="count" role="status">
          {campaigns.length ? `${campaigns.length} ${WHERE[sync]}` : cap(WHERE[sync])}
          {sync === 'local' && (
            <>
              .{' '}
              <Button native>
                <button type="button" className="linkish" onClick={signIn}>
                  Sign in
                </button>
              </Button>{' '}
              to keep them on every device (<a href="/privacy/">privacy</a>)
            </>
          )}
        </p>
        {/* With none yet, Import sits beside the empty state's button. */}
        {campaigns.length > 0 && (
          <BackupTools
            noun="campaigns"
            count={campaigns.length}
            onExport={() => download(fileName('duality-campaigns'), exportCampaigns(campaigns))}
            onImport={importFile}
          />
        )}
        {/* With none yet, the empty state below holds the one button. */}
        {campaigns.length > 0 && (
          <Button native>
            <button type="button" className="btn" onClick={create}>
              New campaign
            </button>
          </Button>
        )}
      </div>
      <section className="camp-section" aria-label="Campaigns you GM">
        <Head aside={campaigns.length || undefined}>Campaigns you GM</Head>
        {campaigns.length === 0 ? (
          <div className="camp-start">
            <p>
              Run a game from one screen: the party, Fear, countdowns, NPCs, a session log, and
              encounters built with the SRD's Battle Points from its adversaries and environments.
            </p>
            <ol className="camp-steps">
              <li>
                <b>Start a campaign</b>
                <span>Name it and set the party's level.</span>
              </li>
              <li>
                <b>Add the party</b>
                <span>Link characters from the Builder, or add them by name and level.</span>
              </li>
              <li>
                <b>Build an encounter</b>
                <span>
                  Spend Battle Points on adversaries, then run it with live HP and Stress.
                </span>
              </li>
            </ol>
            <span className="camp-start-buttons">
              <Button native>
                <button type="button" className="btn" onClick={create}>
                  Start a campaign
                </button>
              </Button>
              <BackupTools
                noun="campaigns"
                count={0}
                onExport={() => {}}
                onImport={importFile}
                button
              />
            </span>
          </div>
        ) : (
          <div className="camp-grid masonry">
            {campaigns.map((c) => {
              const pcs = c.party.map((m) => resolve(m, characters))
              const running = c.encounters.find((e) => e.status === 'running')
              const last = [...c.sessions].sort((a, b) => b.number - a.number)[0]
              return (
                <article key={c.id} className="camp-card">
                  <a className="camp-card-head" href={href.campaign(c.id)}>
                    <span className="pcard-banner">
                      <small>Tier</small>
                      {partyTier(c, pcs)}
                    </span>
                    <span className="camp-card-title">
                      <b>{c.name || 'Untitled campaign'}</b>
                      <small>
                        {pcs.length ? pcs.map((p) => p.name).join(', ') : 'No party yet'}
                      </small>
                    </span>
                  </a>
                  <div className="camp-card-body">
                    <div className="camp-card-fear">
                      <span>
                        Fear <b>{c.fear}</b>/{MAX_FEAR}
                      </span>
                      <FearTrack value={c.fear} />
                    </div>
                    <p className="camp-card-line">
                      {[
                        c.encounters.length
                          ? `${c.encounters.length} ${c.encounters.length === 1 ? 'encounter' : 'encounters'}`
                          : 'No encounters yet',
                        last
                          ? `Session ${last.number}${last.title ? `: ${last.title}` : ''}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {running && (
                      <a className="mini gold" href={href.run(c.id, running.id)}>
                        Running: {running.name}
                      </a>
                    )}
                  </div>
                  <footer className="camp-card-foot">
                    <a className="mini" href={href.campaign(c.id)}>
                      Open
                    </a>
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini"
                        onClick={() =>
                          download(fileName(c.name || 'campaign'), exportCampaigns([c]))
                        }
                        title="Save this campaign to a JSON file"
                      >
                        Export
                      </button>
                    </Button>
                    {confirm === c.id ? (
                      <Button native size="sm" variant="danger">
                        <button
                          type="button"
                          className="mini danger"
                          onClick={() => deleteCampaign(c.id)}
                        >
                          Delete for good
                        </button>
                      </Button>
                    ) : (
                      <Button native size="sm">
                        <button type="button" className="mini" onClick={() => setConfirm(c.id)}>
                          Delete
                        </button>
                      </Button>
                    )}
                  </footer>
                </article>
              )
            })}
          </div>
        )}
      </section>
      <JoinedTables />
    </div>
  )
}

function Dashboard({ c }: { c: Campaign }) {
  const characters = useCharacters()
  const seats = useSeats(c)
  const pcs = c.party.map((m) => resolve(m, characters, seats))
  const level = partyLevel(c, pcs)
  const tier = tierOf(level)
  const set = (change: (c: Campaign) => Campaign) => updateCampaign(c.id, change)
  const patch = (p: Partial<Campaign>) => set((x) => ({ ...x, ...p }))

  const addEncounter = () => {
    const e = newEncounter(pcs.length || 4, tier, c.encounters.length + 1)
    set((x) => ({ ...x, encounters: [...x.encounters, e] }))
    navigate(href.encounter(c.id, e.id))
  }

  return (
    <div className="camp camp-dash">
      <header className="camp-bar">
        <a className="camp-back" href={href.list} aria-label="All campaigns">
          ‹
        </a>
        <div className="camp-bar-name">
          <input
            className="camp-name"
            value={c.name}
            placeholder="Name the campaign"
            aria-label="Campaign name"
            onChange={(e) => patch({ name: e.target.value })}
          />
          <input
            className="camp-pitch"
            value={c.pitch}
            placeholder="A one-line pitch"
            aria-label="Campaign pitch"
            onChange={(e) => patch({ pitch: e.target.value })}
          />
        </div>
        <div className="camp-bar-stats">
          <Bubble
            value={level}
            label="Level"
            sub={`Tier ${tier}`}
            lines={
              pcs.length
                ? [...pcs.map((p) => `${p.level} ${p.name}`), `÷ ${pcs.length}, rounded`]
                : ['Set by the campaign until a PC is added']
            }
            total={level}
          />
        </div>
        {/* With none yet, "Build the first encounter" in its column is the one button. */}
        {c.encounters.length > 0 && (
          <Button native variant="primary">
            <button type="button" className="btn gold" onClick={addEncounter}>
              New encounter
            </button>
          </Button>
        )}
      </header>

      <section className="camp-party" aria-label="Party">
        <Head aside={pcs.length ? `${pcs.length} PCs` : undefined}>Party</Head>
        <Party c={c} pcs={pcs} characters={characters} />
      </section>

      <div className="camp-cols">
        <section className="camp-col" aria-label="Fear and countdowns">
          <Head aside={`${c.fear}/${MAX_FEAR}`}>Fear</Head>
          <div className="camp-fear">
            <FearTrack value={c.fear} onChange={(fear) => patch({ fear })} big />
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

          <Head aside={c.countdowns.length || undefined}>Countdowns</Head>
          <Countdowns c={c} />
        </section>

        <section className="camp-col" aria-label="Encounters and sessions">
          <Head aside={c.encounters.length || undefined}>Encounters</Head>
          {c.encounters.length === 0 ? (
            <Button native>
              <button type="button" className="camp-empty" onClick={addEncounter}>
                Build the first encounter
              </button>
            </Button>
          ) : (
            <ul className="enc-list">
              {c.encounters.map((e) => {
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
                          {count} {count === 1 ? 'adversary' : 'adversaries'} · {e.partySize} PCs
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
                    {e.status !== 'planned' && <span className="enc-row-status">{e.status}</span>}
                    <a className="mini" href={href.run(c.id, e.id)}>
                      {e.status === 'running' ? 'Resume' : 'Run'}
                    </a>
                  </li>
                )
              })}
            </ul>
          )}

          <Head aside={c.sessions.length || undefined}>Sessions</Head>
          <StartSession c={c} />
          <Sessions c={c} />
        </section>

        <section className="camp-col" aria-label="Rules, NPCs and notes">
          <Head aside={adopted(c.rules).length + c.rules.homebrew.length || undefined}>Rules</Head>
          <RulesList c={c} />
          <Head aside={c.npcs.length || undefined}>NPCs</Head>
          <Npcs c={c} />
          <Head aside={c.homebrew.adversaries.length + c.homebrew.environments.length || undefined}>
            Homebrew
          </Head>
          <HomebrewList c={c} tier={tier} />
          <Head>Notes</Head>
          <textarea
            className="camp-notes"
            value={c.notes}
            placeholder="Threads, secrets, names to remember"
            aria-label="Campaign notes"
            onChange={(e) => patch({ notes: e.target.value })}
          />
          {pcs.length === 0 && (
            <label className="camp-level">
              Party level
              <input
                type="number"
                min={1}
                max={10}
                value={c.partyLevel}
                onChange={(e) =>
                  patch({ partyLevel: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })
                }
              />
            </label>
          )}
        </section>
      </div>
    </div>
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
    updateCampaign(c.id, (x) => ({ ...x, fear: clampFear(x.fear + r.total) }))
    const label = DOWNTIME.find((d) => d.key === kind)?.label ?? ''
    const capped = c.fear + r.total > MAX_FEAR ? ` (capped at ${MAX_FEAR})` : ''
    const later =
      kind === 'short' ? '' : ' Advance any long-term countdowns as the story calls for.'
    setLast(`${label}: ${notation} rolled ${r.total}. Fear is ${fear}${capped}.${later}`)
  }
  return (
    <div className="downtime-fear">
      <span className="muted">The party rests:</span>
      {DOWNTIME.map((d) => (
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
      {last && (
        <p className="muted" role="status">
          {last}
        </p>
      )}
    </div>
  )
}

function Party({
  c,
  pcs,
  characters,
}: {
  c: Campaign
  pcs: Pc[]
  characters: ReturnType<typeof useCharacters>
}) {
  const [name, setName] = useState('')
  const [level, setLevel] = useState(c.partyLevel)
  const table = useCampaignTable(c)
  const players = usePlayers(c)
  const linked = new Set(c.party.map((m) => m.characterId))
  const free = characters.filter((x) => !linked.has(x.id))
  const set = (party: Campaign['party']) => updateCampaign(c.id, (x) => ({ ...x, party }))
  return (
    <>
      {pcs.length > 0 ? (
        <div className="party masonry">
          {pcs.map((p) => {
            const remove = () => {
              const seat = p.member.seat
              if (seat) removeFromTable(c, table, seat)
              else set(c.party.filter((m) => m.id !== p.member.id))
            }
            const label = p.member.seat ? `Remove ${p.name} from the campaign` : `Remove ${p.name}`
            if (p.character)
              return (
                <PartyCard
                  key={p.member.id}
                  c={p.character}
                  sheet={
                    p.member.seat ? href.pc(c.id, p.member.seat) : `/build/c/${p.character.id}/`
                  }
                  player={p.member.seat ? players.get(p.member.seat) : undefined}
                  action={
                    <Button native>
                      <button type="button" className="pcard-x" aria-label={label} onClick={remove}>
                        ×
                      </button>
                    </Button>
                  }
                />
              )
            return (
              <div key={p.member.id} className="pc-row">
                <span className="pc-level" title={`Level ${p.level}`}>
                  {p.level}
                </span>
                <span className="pc-name">
                  <b>{p.name}</b>
                  <small>
                    {p.member.seat && (
                      <span
                        className={`live-dot ${players.get(p.member.seat)?.online ? 'on' : ''}`}
                        title={players.get(p.member.seat)?.online ? 'Here now' : 'Away'}
                      />
                    )}
                    {p.member.seat ? 'Choosing a character' : p.line}
                  </small>
                </span>
                {!p.character && !p.member.seat && (
                  <input
                    className="pc-level-input"
                    type="number"
                    min={1}
                    max={10}
                    aria-label={`${p.name}'s level`}
                    value={p.member.level}
                    onChange={(e) =>
                      set(
                        c.party.map((m) =>
                          m.id === p.member.id
                            ? {
                                ...m,
                                level: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                              }
                            : m,
                        ),
                      )
                    }
                  />
                )}
                <Button native size="sm">
                  <button type="button" className="x" aria-label={label} onClick={remove}>
                    ×
                  </button>
                </Button>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="camp-none">
          No one in the party yet. Add characters from the Builder or by name, or invite your
          players.
        </p>
      )}
      <div className="party-tools">
        <div className="party-adds">
          {free.length > 0 && (
            <select
              className="party-link"
              value=""
              aria-label="Add a character from the Builder"
              onChange={(e) => {
                const ch = characters.find((x) => x.id === e.target.value)
                if (ch)
                  set([...c.party, { id: uid(), name: ch.name, level: 1, characterId: ch.id }])
              }}
            >
              <option value="">Add a character from the Builder…</option>
              {free.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name || 'Unnamed'}
                </option>
              ))}
            </select>
          )}
          <form
            className="party-add"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              set([...c.party, { id: uid(), name: name.trim(), level, characterId: null }])
              setName('')
            }}
          >
            <input
              value={name}
              placeholder="Add a PC by name"
              aria-label="PC name"
              onChange={(e) => setName(e.target.value)}
            />
            <input
              type="number"
              min={1}
              max={10}
              value={level}
              aria-label="Level"
              onChange={(e) => setLevel(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            />
            <Button native size="sm">
              <button type="submit" className="mini">
                Add
              </button>
            </Button>
          </form>
        </div>
        <InvitePlayers c={c} />
      </div>
    </>
  )
}

export function Countdowns({ c, compact }: { c: Campaign; compact?: boolean }) {
  const [name, setName] = useState('')
  const [start, setStart] = useState(4)
  const [kind, setKind] = useState<CountdownKind>('standard')
  const [loop, setLoop] = useState(false)
  const set = (countdowns: Campaign['countdowns']) =>
    updateCampaign(c.id, (x) => ({ ...x, countdowns }))
  return (
    <div className="countdowns">
      {c.countdowns.map((cd) => (
        <CountdownRow
          key={cd.id}
          c={cd}
          onChange={(n) => set(c.countdowns.map((x) => (x.id === cd.id ? n : x)))}
          onRemove={compact ? undefined : () => set(c.countdowns.filter((x) => x.id !== cd.id))}
        />
      ))}
      <form
        className="cd-add"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          set([...c.countdowns, { ...newCountdown(name.trim(), start, kind), loop }])
          setName('')
        }}
      >
        <input
          value={name}
          placeholder="New countdown"
          aria-label="Countdown name"
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="number"
          min={1}
          max={12}
          value={start}
          aria-label="Starting value"
          onChange={(e) => setStart(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
        />
        <select
          value={kind}
          aria-label="Kind"
          onChange={(e) => setKind(e.target.value as CountdownKind)}
        >
          <option value="standard">Standard</option>
          <option value="progress">Progress</option>
          <option value="consequence">Consequence</option>
          <option value="long-term">Long-term</option>
        </select>
        <label className="cd-loop">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
          Loop
        </label>
        <Button native size="sm">
          <button type="submit" className="mini">
            Add
          </button>
        </Button>
      </form>
    </div>
  )
}

function Sessions({ c }: { c: Campaign }) {
  const sorted = [...c.sessions].sort((a, b) => b.number - a.number)
  const set = (sessions: Session[]) => updateCampaign(c.id, (x) => ({ ...x, sessions }))
  const edit = (id: string, p: Partial<Session>) =>
    set(c.sessions.map((s) => (s.id === id ? { ...s, ...p } : s)))
  const add = () =>
    set([
      ...c.sessions,
      {
        id: uid(),
        number: (sorted[0]?.number ?? 0) + 1,
        date: new Date().toISOString().slice(0, 10),
        title: '',
        notes: '',
      },
    ])
  return (
    <div className="sessions">
      <Button native>
        <button type="button" className="camp-empty" onClick={add}>
          Log session {(sorted[0]?.number ?? 0) + 1}
        </button>
      </Button>
      {sorted.map((s) => (
        <div key={s.id} className="session">
          <div className="session-top">
            <span className="session-num">{s.number}</span>
            <input
              className="session-title"
              value={s.title}
              placeholder="What happened"
              aria-label={`Session ${s.number} title`}
              onChange={(e) => edit(s.id, { title: e.target.value })}
            />
            <input
              type="date"
              value={s.date}
              aria-label={`Session ${s.number} date`}
              onChange={(e) => edit(s.id, { date: e.target.value })}
            />
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Delete session ${s.number}`}
                onClick={() => set(c.sessions.filter((x) => x.id !== s.id))}
              >
                ×
              </button>
            </Button>
          </div>
          <textarea
            value={s.notes}
            placeholder="Recap, loot, Fear at the end"
            aria-label={`Session ${s.number} notes`}
            onChange={(e) => edit(s.id, { notes: e.target.value })}
          />
        </div>
      ))}
    </div>
  )
}

function Npcs({ c }: { c: Campaign }) {
  const set = (npcs: Npc[]) => updateCampaign(c.id, (x) => ({ ...x, npcs }))
  const edit = (id: string, p: Partial<Npc>) =>
    set(c.npcs.map((n) => (n.id === id ? { ...n, ...p } : n)))
  return (
    <div className="npcs">
      {c.npcs.map((n) => (
        <div key={n.id} className="npc">
          <div className="npc-top">
            <input
              className="npc-name"
              value={n.name}
              placeholder="Name"
              aria-label="NPC name"
              onChange={(e) => edit(n.id, { name: e.target.value })}
            />
            <label className="npc-diff" title="Difficulty, if the PCs might roll against them">
              <small>Diff</small>
              <input
                type="number"
                min={1}
                max={30}
                value={n.difficulty ?? ''}
                onChange={(e) =>
                  edit(n.id, { difficulty: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Remove ${n.name || 'NPC'}`}
                onClick={() => set(c.npcs.filter((x) => x.id !== n.id))}
              >
                ×
              </button>
            </Button>
          </div>
          <label className="npc-f">
            <small>Description</small>
            <input
              value={n.description}
              placeholder="Who they are, at a glance"
              onChange={(e) => edit(n.id, { description: e.target.value })}
            />
          </label>
          <label className="npc-f">
            <small>Motive</small>
            <input
              value={n.motive}
              placeholder="What they want"
              onChange={(e) => edit(n.id, { motive: e.target.value })}
            />
          </label>
        </div>
      ))}
      <Button native>
        <button
          type="button"
          className="camp-empty"
          onClick={() =>
            set([...c.npcs, { id: uid(), name: '', description: '', motive: '', difficulty: null }])
          }
          title="An NPC needs a name, description and motive (SRD p.91)"
        >
          Add an NPC
        </button>
      </Button>
    </div>
  )
}
