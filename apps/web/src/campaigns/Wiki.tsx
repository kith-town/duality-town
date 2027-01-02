/**
 * A campaign's Wiki tab, for its GM and its players alike: the kit's `<st-wiki>`, the same on every
 * site. Kith.town keeps the pages and says who may change them (`/api/tables/<id>/kith/wiki/`,
 * `src/server/kithTables.ts`). What is open in it is in the address, after the tab's own.
 */
import { type WikiView, wikiQuery, wikiViewOf } from 'kithtown/kith/core'
import { Wiki } from 'kithtown/kith/ui/react/wiki'
import { startWikiPage, wikiDoor } from 'kithtown/kith/ui/wiki'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { navigate, subscribeRoute } from '../lib/router'
import type { Campaign, Npc } from './campaign'
import { InvitePress } from './Invite'
import { AskGmToLink, LinkKith } from './LinkKith'
import { OnceOpen, useCampaignTable } from './LiveTable'
import { BASE, href } from './store'

const onMove = (listener: () => void) => subscribeRoute(BASE, listener)

/** The address of a view on the tab at `tab`. */
const addressOf = (tab: string, view: WikiView): string => {
  const query = wikiQuery(view)
  return query ? `${tab}?${query}` : tab
}

/** What a reader's unsaved pages at live table `id` are kept under; signing out removes them. */
const draftsOf = (id: string): string => {
  const session = sessionState()
  return `${session.status === 'signedIn' ? session.account.account : ''}/${id}`
}

/** The wiki of live table `id`, on the tab at `tab`. */
export function TableWiki({ id, tab }: { id: string; tab: string }) {
  // The same door while the table is the same: a new one reads again.
  const door = useMemo(() => wikiDoor(`/api/tables/${id}/kith/wiki/`), [id])
  const query = useSyncExternalStore(onMove, () => window.location.search)
  const view = useMemo(() => wikiViewOf(Object.fromEntries(new URLSearchParams(query))), [query])
  const to = useCallback((at: WikiView) => addressOf(tab, at), [tab])
  const drafts = useSyncExternalStore(subscribeSession, () => draftsOf(id))
  return (
    <section className="camp-wiki" aria-label="Wiki">
      <Wiki
        door={door}
        view={view}
        to={to}
        drafts={drafts}
        onStWikiGo={e => navigate(e.detail.href, e.detail.replace)}
      />
      <AskGmToLink id={id} />
    </section>
  )
}

/** The GM's: their campaign has its wiki once it is open to players. */
export function CampaignWiki({ c }: { c: Campaign }) {
  return (
    <OnceOpen
      c={c}
      soon={
        <div className="soon">
          <p className="says">
            The people, places and things of your campaign, which everybody in it writes, are here
            once you invite players.
          </p>
          <InvitePress c={c} brief />
        </div>
      }
      away="This campaign’s wiki can’t be reached just now."
      waiting={
        <section className="camp-wiki" aria-label="Wiki">
          <Wiki />
        </section>
      }
    >
      {info => (
        <>
          <TableWiki
            key={info.kithCampaignId ?? ''}
            id={info.id}
            tab={href.campaignTab(c.id, 'wiki')}
          />
          <LinkKith info={info} name={c.name} />
        </>
      )}
    </OnceOpen>
  )
}

/**
 * Begins a wiki page from one of the GM's NPCs, hidden until they say otherwise: what players might
 * learn, and in the GM's own notes what they keep. Undefined for a campaign with no wiki.
 */
export function useNpcToWiki(c: Campaign): ((n: Npc) => void) | undefined {
  const info = useCampaignTable(c)
  if (!info?.kithCampaignId) return undefined
  return n => {
    const view = startWikiPage(draftsOf(info.id), {
      title: n.name,
      kind: 'npc',
      about: n.description,
      gmNotes: [
        n.motive.trim() && `Wants: ${n.motive.trim()}`,
        n.difficulty !== null && `Difficulty: ${n.difficulty}`
      ]
        .filter(Boolean)
        .join('\n\n'),
      from: 'your NPC'
    })
    navigate(addressOf(href.campaignTab(c.id, 'wiki'), view))
  }
}
