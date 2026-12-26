/**
 * Campaigns live in this browser's localStorage, like the Builder's characters,
 * and, for someone signed in, in their account too (`sync.ts` listens here).
 * The store is `lib/listStore.ts`'s.
 */
import { type SheetPage, sheetPage } from '../builder/store'
import { isPlayed } from '../lib/lastOpened'
import { createListStore } from '../lib/listStore'
import { routeHook } from '../lib/useRoute'
import { type Campaign, upgrade } from './campaign'
import type { SrdAdversary, SrdEnvironment } from './data'
import {
  adaptAdversary,
  adaptEnvironment,
  type HomebrewKind,
  newAdversary,
  newEnvironment,
  withoutEntry
} from './homebrew'
import { forgetAgreed } from './roomSync'

const store = createListStore<Campaign>({
  key: 'duality.campaigns.v1',
  kind: 'campaign',
  upgrade,
  opensElsewhere: isPlayed
})

export const {
  all: allCampaigns,
  replace: replaceCampaigns,
  useList: useCampaigns,
  update: updateCampaign,
  onLocalChange
} = store

/** Campaigns new here, already given ids of their own (from a file, or `start.ts`), put first in the list. */
export function addCampaigns(list: Campaign[]) {
  const here = new Set(allCampaigns().map(c => c.id))
  // One the account has may have come with a sync already.
  store.add(list.filter(c => !here.has(c.id)))
}

export function deleteCampaign(id: string) {
  store.write(allCampaigns().filter(c => c.id !== id))
  forgetAgreed(id)
  store.tell({ kind: 'delete', id })
}

/* ---- Homebrew, kept inside its campaign ---- */

/** Add a homebrew entry, blank or adapted from an SRD one, and answer its slug. */
export function addHomebrew(
  id: string,
  kind: HomebrewKind,
  tier: number,
  from?: SrdAdversary | SrdEnvironment
): string {
  let slug = ''
  updateCampaign(id, c => {
    if (kind === 'adversary') {
      const a = from ? adaptAdversary(from as SrdAdversary) : newAdversary(tier)
      slug = a.slug
      return { ...c, homebrew: { ...c.homebrew, adversaries: [a, ...c.homebrew.adversaries] } }
    }
    const e = from ? adaptEnvironment(from as SrdEnvironment) : newEnvironment(tier)
    slug = e.slug
    return { ...c, homebrew: { ...c.homebrew, environments: [e, ...c.homebrew.environments] } }
  })
  return slug
}

/** Remove a homebrew entry, and take it out of every encounter that used it. */
export function deleteHomebrew(id: string, slug: string) {
  updateCampaign(id, c => ({
    ...c,
    homebrew: {
      adversaries: c.homebrew.adversaries.filter(a => a.slug !== slug),
      environments: c.homebrew.environments.filter(e => e.slug !== slug)
    },
    encounters: withoutEntry(c.encounters, slug)
  }))
}

/**
 * ---- Routes, real paths under /campaigns/ (`lib/router.ts`): /campaigns/ the list,
 * /campaigns/g/<id>/ a campaign, /campaigns/g/<id>/e/<eid>/[fight/ or add/],
 * /campaigns/g/<id>/h/<slug>/[e/<eid>/] a homebrew entry (opened from an encounter),
 * /campaigns/g/<id>/pc/<account>/ a player's sheet as the GM sees it,
 * /campaigns/g/<id>/party/, …/prep/, …/kith/ its tabs (the campaign's own address is Overview),
 * …/wiki/?page=<page> what is open in its wiki (`Wiki.tsx`),
 * /campaigns/g/<id>/rules/ the campaign's rules,
 * /campaigns/t/<table id>/ a live table as a player sees it, …/party/ and …/rules/ its tabs,
 * /campaigns/t/<table id>/pc/<account>/ a fellow player's sheet, /campaigns/join/<invite>/ ----
 */
export type Route =
  | { view: 'list' }
  | { view: 'campaign'; id: string; tab: CampaignTab }
  | { view: 'encounter'; id: string; eid: string; tab: EncounterTab | null }
  | { view: 'homebrew'; id: string; slug: string; back: string | null }
  /** A seat's sheet, with the Builder's own pages: `…/pc/<account>/features/`, `…/story/`, `…/log/` and the rest. */
  | { view: 'pc'; id: string; account: string; page: SheetPage }
  | { view: 'rules'; id: string }
  | { view: 'table'; table: string; tab: PlayerTab }
  | { view: 'tablePc'; table: string; account: string; page: SheetPage }
  | { view: 'join'; invite: string }

export const BASE = '/campaigns/'

/**
 * A campaign page's tabs: the tab row every campaign page in the Kith.town
 * family shares (Overview, the party, the GM's Prep, Wiki, Safety, Notes, and Kith.town last, with
 * all that is done through it), in Duality Town's own look. Each is its own page address
 * (`/campaigns/g/<id>/party/`); the campaign's own address is Overview, so every old link lands
 * where it did.
 */
export const CAMPAIGN_TABS = [
  'overview',
  'party',
  'prep',
  'wiki',
  'safety',
  'notes',
  'kith'
] as const
export type CampaignTab = (typeof CAMPAIGN_TABS)[number]

/** The same tabs as a player has them. Prep and Notes are the GM's: of those, players see the rules. */
export const PLAYER_TABS = ['overview', 'party', 'rules', 'wiki', 'safety', 'kith'] as const
export type PlayerTab = (typeof PLAYER_TABS)[number]

/** An encounter's pages: all it takes to run it, and whom to put in it. */
export const ENCOUNTER_TABS = ['fight', 'add'] as const
export type EncounterTab = (typeof ENCOUNTER_TABS)[number]

/** The addresses tabs had before, which old links still lead to. */
const WAS: Record<string, string> = { table: 'prep', scene: 'fight', run: 'fight' }

export function parse(parts: string[]): Route {
  const [g, id, e, eid, run, back] = parts
  if (g === 't' && id)
    return e === 'pc' && eid
      ? { view: 'tablePc', table: id, account: eid, page: sheetPage(run) }
      : {
          view: 'table',
          table: id,
          tab: PLAYER_TABS.find(t => t === (e === 'table' ? 'rules' : e)) ?? 'overview'
        }
  if (g === 'join' && id) return { view: 'join', invite: id }
  if (g !== 'g' || !id) return { view: 'list' }
  if (e === 'pc' && eid) return { view: 'pc', id, account: eid, page: sheetPage(run) }
  if (e === 'rules') return { view: 'rules', id }
  if (e === 'h' && eid)
    return { view: 'homebrew', id, slug: eid, back: run === 'e' && back ? back : null }
  if (e === 'e' && eid)
    return {
      view: 'encounter',
      id,
      eid,
      tab: ENCOUNTER_TABS.find(t => t === (WAS[run ?? ''] ?? run)) ?? null
    }
  return {
    view: 'campaign',
    id,
    tab: CAMPAIGN_TABS.find(t => t === (WAS[e ?? ''] ?? e)) ?? 'overview'
  }
}

export const useRoute = routeHook<Route>(BASE, parse, { view: 'list' })

const g = (id: string) => `${BASE}g/${id}/`
export const href = {
  list: BASE,
  campaign: g,
  /** One of a campaign's tabs; Overview is the campaign's own address. */
  campaignTab: (id: string, tab: CampaignTab) => (tab === 'overview' ? g(id) : `${g(id)}${tab}/`),
  /** Its own address opens the tab that fits: the fight, or while nobody is in it, whom to add. */
  encounter: (id: string, eid: string, tab?: EncounterTab) =>
    `${g(id)}e/${eid}/${tab ? `${tab}/` : ''}`,
  homebrew: (id: string, slug: string, back?: string) =>
    `${g(id)}h/${slug}/${back ? `e/${back}/` : ''}`,
  /** A player's sheet: from the GM's campaign, or from a table the viewer plays at. */
  pc: (id: string, account: string) => `${g(id)}pc/${account}/`,
  rules: (id: string) => `${g(id)}rules/`,
  table: (table: string) => `${BASE}t/${table}/`,
  /** One of its tabs, as a player sees it; Overview is the table's own address. */
  tableTab: (table: string, tab: PlayerTab) =>
    tab === 'overview' ? `${BASE}t/${table}/` : `${BASE}t/${table}/${tab}/`,
  tablePc: (table: string, account: string) => `${BASE}t/${table}/pc/${account}/`,
  join: (invite: string) => `${BASE}join/${invite}/`
}

/** The page of table `table` that shows a player what the GM's address `route` shows its GM. */
export function playerHref(route: Route, table: string): string {
  if (route.view === 'pc')
    return `${href.tablePc(table, route.account)}${route.page === 'sheet' ? '' : `${route.page}/`}`
  const tab = route.view === 'campaign' && (route.tab === 'prep' ? 'rules' : route.tab)
  return tab && tab !== 'notes' ? href.tableTab(table, tab) : href.table(table)
}
