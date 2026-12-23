/**
 * The Campaigns island: the GM's list of campaigns, a campaign's page and its
 * tabs (`Dashboard.tsx`), and its encounters, switched by the page address.
 */

import { KITH_SITE } from 'kithtown/kith/core'
import { Button } from 'kithtown/ui/react/button'
import { useEffect } from 'react'
import { cap } from '../builder/marks'
import { useCharacters } from '../builder/store'
import BackupTools from '../components/BackupTools'
import { SAVED_WHERE, SaveNotice } from '../components/SaveNotice'
import { ask } from '../lib/ask'
import { signIn } from '../lib/auth/session'
import { download, fileName, parseJson } from '../lib/backup'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSettling, useSignedOutHere, useWaited } from '../lib/settling'
import type { SyncStatus } from '../lib/syncStatus'
import { UndoHost } from '../lib/undo'
import { refreshTables, useTables } from '../table/tables'
import { exportCampaigns, importCampaigns } from './backup'
import { type Campaign, MAX_FEAR, uid } from './campaign'
import { Dashboard } from './Dashboard'
import EncounterView from './EncounterView'
import HomebrewView from './HomebrewView'
import { JoinView } from './JoinView'
import { GmSync, JoinedTables } from './LiveTable'
import { FearTrack, Head } from './parts'
import { partyTier, resolve } from './party'
import RulesView from './RulesView'
import RunView from './RunView'
import { GmSeatSheet, TableSeatSheet } from './SeatSheet'
import { StartDialog } from './StartDialog'
import { addCampaigns, deleteCampaign, href, playerHref, useCampaigns, useRoute } from './store'
import { campaignSync, useSyncStatus } from './sync'
import { TableView } from './TableView'
import { useStartCampaign } from './useStartCampaign'

export default function CampaignsApp() {
  return (
    <>
      <Views />
      <UndoHost />
    </>
  )
}

function Views() {
  const all = useCampaigns()
  const { away, tables, loaded, error } = useTables()
  // Hidden with their Kith.town campaign: kept, and shown again as they were when that is.
  const campaigns = away.length ? all.filter(c => !away.includes(c.id)) : all
  const route = useRoute()
  // Read here, not in the list, so a campaign opened by its link syncs too.
  const sync = useSyncStatus()
  const settling = useSettling(sync)
  const waited = useWaited()
  const c = 'id' in route ? campaigns.find(x => x.id === route.id) : undefined
  // The GM's address for a campaign they play in, as Kith.town and a shared link have it.
  const at = 'id' in route && !c ? tables.find(t => t.playing === route.id)?.id : undefined
  const mine = at && playerHref(route, at)
  useEffect(() => {
    if (mine) navigate(mine, true)
  }, [mine])
  // A table's pages and an invite name the tab themselves, once they are read.
  usePageTitle(route.view === 'list' ? 'Campaigns' : c && (c.name.trim() || 'Untitled campaign'))
  if (route.view === 'list')
    return (
      <List
        campaigns={campaigns}
        hidden={all.length - campaigns.length}
        sync={sync}
        settling={settling}
      />
    )
  if (route.view === 'table') return <TableView id={route.table} tab={route.tab} />
  if (route.view === 'tablePc')
    return <TableSeatSheet table={route.table} account={route.account} page={route.page} />
  if (route.view === 'join') return <JoinView invite={route.invite} />
  if (!c && (settling || (!loaded && !waited) || mine)) return <Loading />
  if (!c && (error || !loaded))
    return (
      <div className="camp-missing">
        <h1>Campaigns can’t be reached</h1>
        <p role="status">The campaigns you play in could not be read. Check your connection.</p>
        <Button native variant="primary">
          <button type="button" className="btn" onClick={() => void refreshTables()}>
            Try again
          </button>
        </Button>
      </div>
    )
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
  const notice = <SaveNotice sync={sync} what="campaign" />
  if (route.view === 'campaign')
    return (
      <>
        {notice}
        <GmSync c={c} />
        <Dashboard c={c} tab={route.tab} />
      </>
    )
  if (route.view === 'pc') return <GmSeatSheet c={c} account={route.account} page={route.page} />
  if (route.view === 'rules')
    return (
      <>
        {notice}
        <GmSync c={c} />
        <RulesView c={c} />
      </>
    )
  if (route.view === 'homebrew')
    return (
      <>
        <GmSync c={c} />
        <HomebrewView c={c} slug={route.slug} back={route.back} />
      </>
    )
  const e = c.encounters.find(x => x.id === route.eid)
  if (!e)
    return (
      <>
        <GmSync c={c} />
        <div className="camp-missing">
          <h1>Encounter not found</h1>
          <p>
            <a href={href.campaign(c.id)}>Back to {c.name || 'the campaign'}</a>
          </p>
        </div>
      </>
    )
  return (
    <>
      {notice}
      <GmSync c={c} />
      {route.view === 'run' ? <RunView c={c} e={e} /> : <EncounterView c={c} e={e} />}
    </>
  )
}

/** As the page says before this app starts. */
function Loading() {
  return <p className="muted">Loading campaigns…</p>
}

function List({
  campaigns,
  hidden,
  sync,
  settling
}: {
  campaigns: Campaign[]
  hidden: number
  sync: SyncStatus
  settling: boolean
}) {
  const offerSignIn = useSignedOutHere()
  const { tables } = useTables()
  // Someone who only plays comes for their game, not for how to run one.
  const playsOnly = campaigns.length === 0 && tables.some(t => t.role === 'player')
  const characters = useCharacters()
  const starting = useStartCampaign()
  const remove = async (c: Campaign) => {
    const sure = await ask({
      heading: `Delete ${c.name || 'this untitled campaign'}?`,
      message: `Its encounters, notes and homebrew go with it${
        campaignSync.goesFromAccount(c.id) ? ', and any players lose their seats' : ''
      }. It cannot be undone.`,
      confirmLabel: 'Delete'
    })
    if (sure) deleteCampaign(c.id)
  }
  const importFile = async (text: string) => {
    const ids = new Set(characters.map(x => x.id))
    const { items, rejected } = importCampaigns(parseJson(text), uid, ids)
    if (items.length > 0) await starting.mayImport()
    addCampaigns(items)
    const added =
      items.length === 1
        ? `Added ${items[0]?.name || 'an untitled campaign'}`
        : `Added ${items.length} campaigns`
    return rejected ? `${added}; ${rejected} could not be read.` : `${added}.`
  }
  return (
    <div className="camp-list">
      <StartDialog starting={starting} />
      <div className="title-row">
        <h1>Campaigns</h1>
        <p className="count" role="status">
          {campaigns.length ? `${campaigns.length} ${SAVED_WHERE[sync]}` : cap(SAVED_WHERE[sync])}
          {offerSignIn && (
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
            <button
              type="button"
              className="btn"
              aria-busy={starting.busy}
              onClick={starting.create}
            >
              New campaign
            </button>
          </Button>
        )}
      </div>
      {hidden > 0 && (
        <p className="count" role="status">
          {hidden === 1 ? '1 campaign is' : `${hidden} campaigns are`} hidden because the Kith.town
          account that runs {hidden === 1 ? 'it' : 'them'} is deleted. Nothing is lost: sign in to{' '}
          <a href={`${KITH_SITE}/sign-in/`}>Kith.town</a> with it to bring{' '}
          {hidden === 1 ? 'it' : 'them'} back.
        </p>
      )}
      {playsOnly && <JoinedTables />}
      <section className="camp-section" aria-label="Campaigns you GM">
        <Head aside={campaigns.length || undefined}>Campaigns you GM</Head>
        {campaigns.length === 0 && settling ? (
          <Loading />
        ) : campaigns.length === 0 ? (
          <div className="camp-start">
            <p>
              Run a game from one screen: the party, Fear, countdowns, NPCs, a session log, and
              encounters built with the SRD’s Battle Points from its adversaries and environments.
            </p>
            {!playsOnly && (
              <ol className="camp-steps">
                <li>
                  <b>New campaign</b>
                  <span>Name it and set the party’s level.</span>
                </li>
                <li>
                  <b>Add the party</b>
                  <span>Add characters you made in Build, or add them by name and level.</span>
                </li>
                <li>
                  <b>Build an encounter</b>
                  <span>
                    Spend Battle Points on adversaries, then run it with live HP and Stress.
                  </span>
                </li>
              </ol>
            )}
            <span className="camp-start-buttons">
              <Button native>
                <button
                  type="button"
                  className="btn"
                  aria-busy={starting.busy}
                  onClick={starting.create}
                >
                  New campaign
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
            {campaigns.map(c => {
              const pcs = c.party.map(m => resolve(m, characters))
              const running = c.encounters.find(e => e.status === 'running')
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
                      <small>{pcs.length ? pcs.map(p => p.name).join(', ') : 'No party yet'}</small>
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
                        last ? `Session ${last.number}${last.title ? `: ${last.title}` : ''}` : null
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
                    <a className="mini main" href={href.campaign(c.id)}>
                      Open
                    </a>
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini quiet"
                        onClick={() =>
                          download(fileName(c.name || 'campaign'), exportCampaigns([c]))
                        }
                        title="Save this campaign to a JSON file"
                      >
                        Export
                      </button>
                    </Button>
                    <Button native size="sm">
                      <button type="button" className="mini quiet" onClick={() => void remove(c)}>
                        Delete
                      </button>
                    </Button>
                  </footer>
                </article>
              )
            })}
          </div>
        )}
      </section>
      {!playsOnly && <JoinedTables />}
    </div>
  )
}
