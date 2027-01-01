/**
 * The Campaigns island: the GM's list of campaigns, a campaign's page and its
 * tabs (`Dashboard.tsx`), and its encounters, switched by the page address.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect } from 'react'
import { Waiting } from '../builder/Halves'
import { SaveNotice } from '../components/SaveNotice'
import { useWhichToKeep } from '../components/useWhichToKeep'
import { useFocusOnMove } from '../lib/focus'
import { keepLast, lastOpened } from '../lib/lastOpened'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSettling, useWaited } from '../lib/settling'
import { UndoHost } from '../lib/undo'
import { refreshTables, useTables } from '../table/tables'
import { TAB_NAMES } from './CampaignFrame'
import type { Campaign } from './campaign'
import { Dashboard } from './Dashboard'
import EncounterView from './EncounterView'
import HomebrewView from './HomebrewView'
import { JoinView } from './JoinView'
import { List } from './List'
import { GmSync } from './LiveTable'
import { counted, Told } from './parts'
import RulesView from './RulesView'
import { GmSeatSheet, TableSeatSheet } from './SeatSheet'
import { href, playerHref, type Route, useCampaigns, useRoute } from './store'
import { campaignSync, useSyncStatus } from './sync'
import { TableView } from './TableView'
import { askWords } from './whichToKeep'

const LIST = { href: href.list, label: 'All campaigns' }

export default function CampaignsApp() {
  return (
    <>
      <Views />
      <UndoHost />
    </>
  )
}

/** What a page of a campaign shows, for the browser's tab: its Overview goes by the campaign's name. */
function viewName(route: Route, c: Campaign): string | undefined {
  if (route.view === 'campaign') return route.tab === 'overview' ? undefined : TAB_NAMES[route.tab]
  if (route.view === 'encounter')
    return c.encounters.find(e => e.id === route.eid)?.name.trim() || 'Untitled encounter'
  if (route.view === 'homebrew')
    return (
      [...c.homebrew.adversaries, ...c.homebrew.environments]
        .find(x => x.slug === route.slug)
        ?.name.trim() || 'Homebrew'
    )
  if (route.view === 'rules') return 'Rules'
  return undefined
}

function Views() {
  const all = useCampaigns()
  const { away, tables, loaded, error } = useTables()
  // Hidden with their Kith.town campaign: kept, and shown again as they were when that is.
  const campaigns = away.length ? all.filter(c => !away.includes(c.id)) : all
  const route = useRoute()
  // Read here, not in the list, so a campaign opened by its link syncs too.
  const sync = useSyncStatus()
  useWhichToKeep(campaignSync, askWords)
  const settling = useSettling(sync)
  const waited = useWaited()
  const c = 'id' in route ? campaigns.find(x => x.id === route.id) : undefined
  // The GM's address for a campaign they play in, as Kith.town and a shared link have it.
  const at = 'id' in route && !c ? tables.find(t => t.playing === route.id)?.id : undefined
  const mine = at && playerHref(route, at)
  // With what is open in the wiki, which goes by the same name there.
  const wiki = route.view === 'campaign' && route.tab === 'wiki'
  useEffect(() => {
    if (mine) navigate(`${mine}${wiki ? window.location.search : ''}`, true)
  }, [mine, wiki])
  // A table's pages, a player's sheet and an invite name the tab themselves, once they are read.
  const name = c && (c.name.trim() || 'Untitled campaign')
  usePageTitle(
    ...(route.view === 'list'
      ? ['Campaigns']
      : c && route.view !== 'pc'
        ? [viewName(route, c), name]
        : [])
  )
  useFocusOnMove()
  // What the home page leads back to: the one that is open, or on the list, with none kept yet, the
  // latest. One they play in is kept by its own page (`TableView.tsx`).
  const open = c ?? (route.view === 'list' && !lastOpened('campaign') ? campaigns[0] : undefined)
  useEffect(() => {
    if (!open) return
    const players = open.party.length
    keepLast('campaign', {
      id: open.id,
      name: open.name.trim() || 'Untitled campaign',
      line: players ? `Campaign, ${counted(players, 'player')}` : 'Campaign',
      href: href.campaign(open.id)
    })
  }, [open])
  if (route.view === 'list')
    return (
      <List
        campaigns={campaigns}
        hidden={all.length - campaigns.length}
        sync={sync}
        settling={settling || (!loaded && !waited)}
      />
    )
  if (route.view === 'table') return <TableView id={route.table} tab={route.tab} />
  if (route.view === 'tablePc')
    return <TableSeatSheet table={route.table} account={route.account} page={route.page} />
  if (route.view === 'join') return <JoinView invite={route.invite} />
  if (!c && (settling || (!loaded && !waited) || mine)) return <Loading />
  if (!c && (error || !loaded))
    return (
      <Told title="Campaigns can’t be reached" back={LIST}>
        <p role="status">The campaigns you play in could not be read. Check your connection.</p>
        <Button native>
          <button type="button" className="btn" onClick={() => void refreshTables()}>
            Try again
          </button>
        </Button>
      </Told>
    )
  if (!c)
    return (
      <Told title="Campaign not found" back={LIST}>
        <p>
          Campaigns are saved in the browser they were made in, or in your account once you sign in.
        </p>
      </Told>
    )
  const notice = <SaveNotice sync={sync} what="campaign" why={campaignSync.why()} />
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
        <Told
          title="Encounter not found"
          back={{ href: href.campaign(c.id), label: c.name || 'Untitled campaign' }}
        >
          <p>It may have been deleted. The campaign’s Overview has the ones it holds.</p>
        </Told>
      </>
    )
  return (
    <>
      {notice}
      <GmSync c={c} />
      <EncounterView key={e.id} c={c} e={e} tab={route.tab} />
    </>
  )
}

/** One campaign, or a page of it. */
function Loading() {
  return <Waiting of="tabs">Opening the campaign…</Waiting>
}
