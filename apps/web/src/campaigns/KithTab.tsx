/**
 * A campaign's Kith.town tab (docs/adr/006-kith-managed-tables.md), for its GM and its players
 * alike: all that is done through Kith.town is here, and nowhere else on the page. It holds the
 * kit's Kith section (`<st-campaign-card variant="member">`, the same on every site): the next
 * session and who is coming, the reader's answer, the Discord channel, what is coming up and the
 * last recaps (`/api/tables/<id>/kith/`, `src/server/kith.ts`). Kith.town keeps that schedule; the
 * campaign keeps its own seats and plays on without it, and the tab says why whenever Kith.town has
 * no campaign to show here. A campaign made here gets its Kith.town side on its own, so nobody
 * pastes or links anything.
 *
 * The stop sign needs none of this (`table/stop.tsx`). Kith's times are unix seconds.
 */

import type { ManagedTable } from 'kithtown/client'
import {
  CampaignCard,
  type CampaignCardAnswerDetail,
  type CampaignCardWaiting,
  memberCampaign
} from 'kithtown/kith/ui/react/campaign-card'
import { ManagedBy } from 'kithtown/kith/ui/react/managed-by'
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import { hadSection, sawSection } from '../table/kithSection'
import type { TableInfo } from '../table/tables'
import type { Campaign } from './campaign'
import { OnceOpen, useCampaignTable } from './LiveTable'

/** Loads the kit's element; a failed load (a stale deploy) leaves the wrapper's plain host. */
function define(): Promise<unknown> {
  return import('kithtown/kith/ui/campaign-card').catch(() => undefined)
}

/**
 * How long after a table opens, or gets its name, its Kith.town side is read again, once it may be
 * set up: the server gives a first name 10 seconds to be typed (`NAMING_MS`).
 */
const SETUP_SETTLES_MS = [5_000, 15_000]

/** How often a section is read again on a page being looked at: a session added since shows. */
const ASKED_AGAIN_MS = 60_000

/** Such a read, for which the site takes no Discord channel from another campaign (`src/server/kith.ts`). */
const ASKED_AGAIN = '?again'

/**
 * The table's Kith.town side: the Kith table; `off`, its GM took it off Kith.town
 * (as the page allowed before); `hidden`, its GM hid the section (still run there);
 * `why`, the card's reason for no table.
 */
type Side = {
  table: ManagedTable | null
  off?: true
  hidden?: true
  why?: CampaignCardWaiting
  /** Kith.town's own words for refusing this player a seat there. */
  says?: string
}

async function kithSide(id: string, path: string, init: RequestInit = {}): Promise<Side> {
  const res = await fetch(`/api/tables/${id}/kith/${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: init.body ? { 'content-type': 'application/json' } : undefined
  })
  const said = (await res.json().catch(() => ({}))) as {
    table?: ManagedTable | null
    off?: boolean
    hidden?: boolean
    why?: CampaignCardWaiting
    says?: string
    errorMessage?: string
  }
  if (!res.ok)
    throw new Error(said.errorMessage ?? `Kith.town could not be reached (${res.status})`)
  return {
    table: said.table ?? null,
    ...(said.off === true ? { off: true as const } : {}),
    ...(said.hidden === true ? { hidden: true as const } : {}),
    ...(said.why === undefined ? {} : { why: said.why }),
    ...(said.says === undefined ? {} : { says: said.says })
  }
}

/** Each table's side as last read, by reader and table, so coming back to it draws it at once. */
const lastRead = new Map<string, Side>()

const readerOf = (id: string) => {
  const session = sessionState()
  return `${session.status === 'signedIn' ? session.account.account : ''}/${id}`
}

/** A table's Kith.town side: undefined until first read, or the reason it could not be read. */
export type Kith = {
  side: Side | { failed: string } | undefined
  /** A newer answer, saved from this page. */
  setSide: (side: Side) => void
  /** Reads it once more, after it could not be read. */
  again: () => void
}

/**
 * The Kith.town side of live table `id`: what was last read of it, read again behind that. The page
 * reads it, not the tab, which is told what it has to say on its name before it is opened.
 */
export function useKith(
  id: string | null,
  { campaignId, kithCampaignId }: Pick<Partial<TableInfo>, 'campaignId' | 'kithCampaignId'> = {}
): Kith {
  const [read, setRead] = useState<{ id: string; side: Side | { failed: string } }>()
  // What was read of another table is not said of this one.
  const side = id === null ? undefined : read?.id === id ? read.side : lastRead.get(readerOf(id))
  const saves = useRef(0)
  const asks = useRef(0)
  const [tries, setTries] = useState(0)
  const again = useCallback(() => setTries(n => n + 1), [])
  const setSide = useCallback(
    (side: Side) => {
      if (id === null) return
      saves.current++
      lastRead.set(readerOf(id), side)
      // Neither: Kith.town could not be reached, or is still being set up, which says nothing.
      if (side.hidden || side.off) sawSection({ id, campaignId }, false)
      else if (side.table) sawSection({ id, campaignId }, true)
      setRead({ id, side })
    },
    [id, campaignId]
  )
  // Read again too once the campaign is known to be another one on Kith.town.
  useEffect(() => {
    if (id === null) return
    let live = true
    const before = saves.current
    kithSide(id, '').then(
      // Something saved while this was read is the newer answer. An empty one still replaces
      // the last: a player taken off the table is told the same as when Kith.town is away.
      side => live && saves.current === before && setSide(side),
      (e: unknown) =>
        live &&
        setRead(was =>
          was?.id === id || lastRead.has(readerOf(id))
            ? was
            : { id, side: { failed: (e as Error).message } }
        )
    )
    return () => {
      live = false
    }
  }, [id, kithCampaignId, tries, setSide])
  // A schedule changes on Kith.town while this page stays open, and Kith.town may be away
  // or this campaign not there yet: read again now and then, and as the reader comes back.
  const shown = side !== undefined && 'table' in side && side.table !== null
  // Hidden too: its GM may show it again. And unread: the connection may be back.
  const kept =
    shown || (side !== undefined && ('why' in side || 'hidden' in side || 'failed' in side))
  useEffect(() => {
    if (!kept || id === null) return
    let live = true
    const look = () => {
      if (document.visibilityState !== 'visible') return
      const before = saves.current
      const ask = ++asks.current
      kithSide(id, ASKED_AGAIN).then(
        read => {
          // Only the newest ask, and nothing saved since, is the schedule as it stands.
          if (!live || saves.current !== before || asks.current !== ask) return
          // Away for a moment takes nothing off the page: what was read stands.
          if (shown && read.why === 'away') return
          setSide(read)
        },
        () => undefined
      )
    }
    const timer = setInterval(look, ASKED_AGAIN_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [kept, shown, id, setSide])
  return { side, setSide, again }
}

/** What the tab says on its own name: the next session still asks the reader whether they come. */
export function answerWanted({ side }: Kith): string | undefined {
  const next = side && 'table' in side ? side.table?.next : undefined
  return next?.canAnswer && !next.myIntent ? 'The next session wants your answer' : undefined
}

/**
 * Whether players have the tab: not where the GM hid it, or took the campaign off Kith.town. Until
 * that is read, as it was when this browser last read it.
 */
export const hasKithTab = (id: string, { side }: Kith): boolean =>
  side && 'table' in side ? !side.hidden && !side.off : hadSection(id) !== false

/** While Kith.town is first asked. */
const Asking = () => (
  <p className="says" role="status">
    Asking Kith.town…
  </p>
)

/**
 * A campaign goes on Kith.town after its GM opens it here, once it has a name and
 * its GM has signed in there: often a minute, but nobody can promise when.
 */
const NOT_THERE_YET =
  'This campaign isn’t on Kith.town, so its schedule and recaps don’t show here. A new campaign is added once it has a name and its GM has signed in at kith.town.'

/** Kith.town won't show it: usually no seat there, but it may be gone from there too. */
const STILL_WORKS = 'The campaign here still works.'
const NOT_SHOWN = {
  gm: `Kith.town isn’t showing you this campaign as its GM, so its schedule and recaps don’t show here. ${STILL_WORKS}`,
  player: `Kith.town isn’t showing you this campaign, so you may not have a seat there. Ask your GM. ${STILL_WORKS}`
}

/** The tab for one of the players. An answer goes to Kith.town through this site, and the card shows what was saved. */
export function PlayerKith({ id, kith: { side, setSide, again } }: { id: string; kith: Kith }) {
  if (side === undefined) return <Asking />
  if (!('table' in side)) return <Unread why={side.failed} again={again} />
  if (side.table) return <KithCard id={id} table={side.table} onSide={setSide} />
  if (side.why) return <KithWhyNot why={side.why} says={side.says} />
  return <p className="says">Your GM keeps this campaign’s schedule somewhere else.</p>
}

/** It could not be read. Coming back to the tab asks once more. */
function Unread({ why, again }: { why: string; again: () => void }) {
  useEffect(again, [again])
  return (
    <p className="live-error" role="alert">
      {why}. {STILL_WORKS}
    </p>
  )
}

/** The section with no campaign to show, and why. */
function KithWhyNot({
  why,
  says,
  gm = false,
  children
}: {
  why: CampaignCardWaiting
  says?: string | undefined
  gm?: boolean
  children?: ReactNode
}) {
  useEffect(() => {
    void define()
  }, [])
  return (
    <section className="kith" aria-label="Kith.town">
      <CampaignCard
        variant="member"
        waiting={why}
        pendingLabel={NOT_THERE_YET}
        unseatedLabel={says ? `${says} ${STILL_WORKS}` : gm ? NOT_SHOWN.gm : NOT_SHOWN.player}
      />
      <div className="kith-foot">
        <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
        {children}
      </div>
    </section>
  )
}

/** Brings a message into view as it is drawn: a reader scrolled to the answer buttons is past it. */
const intoView = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' })

function KithCard({
  id,
  table,
  onSide,
  children
}: {
  id: string
  table: ManagedTable
  onSide: (side: Side) => void
  /** The GM's control over the tab, at its foot. */
  children?: ReactNode
}) {
  useEffect(() => {
    void define()
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A pick dropped while one saves: drawn again, so the card shows the saved answer.
  const [, redraw] = useState(0)
  const next = table.next
  const onStAnswer = useCallback(
    (event: CustomEvent<CampaignCardAnswerDetail>) => {
      if (next === null || busy) {
        redraw(n => n + 1)
        return
      }
      setBusy(true)
      setError(null)
      kithSide(id, 'answer/', {
        method: 'PUT',
        body: JSON.stringify({ sessionId: next.sessionId, intent: event.detail.answer })
      })
        .then(
          after => {
            if (after.table !== null) onSide(after)
          },
          (e: unknown) => {
            setError((e as Error).message)
            redraw(n => n + 1)
          }
        )
        .finally(() => setBusy(false))
    },
    [id, next, busy, onSide]
  )
  return (
    <section className="kith" aria-label="Kith.town">
      {/* Over the card: under it, a long recap would put this off the screen from the buttons. */}
      {error && (
        <p ref={intoView} className="live-error" role="alert">
          {error}
        </p>
      )}
      <CampaignCard variant="member" campaign={memberCampaign(table)} onStAnswer={onStAnswer} />
      <div className="kith-foot">
        <ManagedBy target="_blank" href={table.url}>
          Powered by Kith.town
        </ManagedBy>
        {children}
      </div>
    </section>
  )
}

/** The tab for the GM: what it will hold, until their campaign is open to players. */
export function CampaignKith({ c, kith }: { c: Campaign; kith: Kith }) {
  return (
    <OnceOpen
      c={c}
      soon={
        <section className="kith" aria-label="Kith.town">
          <p className="says">
            Kith.town keeps a campaign’s schedule, who is coming and its recaps. They show here once
            you invite players.
          </p>
          <div className="kith-foot">
            <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
          </div>
        </section>
      }
      away="This campaign’s Kith.town side can’t be read just now."
      waiting={<Asking />}
    >
      {info => <GmKith info={info} name={c.name} kith={kith} />}
    </OnceOpen>
  )
}

/** The live table of campaign `c` as `useKith` reads it: one with no name yet is not on Kith.town. */
export function useCampaignKith(c: Campaign): Kith {
  const info = useCampaignTable(c)
  return useKith(info && (info.kithCampaignId || c.name.trim()) ? info.id : null, info ?? {})
}

/**
 * The kit's Kith section once Kith.town links the table, and the GM's one control: hiding the tab
 * from everyone here, or showing it again (Jrvs, Dec 16: a GM can't take a campaign off Kith.town,
 * where every campaign is kept, only hide its section). Nothing to link by hand.
 */
function GmKith({
  info,
  name,
  kith: { side, setSide, again }
}: {
  info: TableInfo
  name: string
  kith: Kith
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Not on Kith.town yet: its side is being set up after the table opened, so read again.
  const waiting =
    side !== undefined && 'table' in side && side.table === null && !side.off && !side.hidden
  useEffect(() => {
    if (!waiting) return
    let live = true
    const read = () =>
      kithSide(info.id, '').then(
        // Hidden since it was asked, that is the newer answer.
        side => live && setSide(side),
        () => undefined
      )
    const timers = SETUP_SETTLES_MS.map(after => setTimeout(read, after))
    return () => {
      live = false
      for (const timer of timers) clearTimeout(timer)
    }
    // `name`: typed on, its side is made later.
  }, [waiting, info.id, name, setSide])
  const hide = useCallback(
    async (hidden: boolean) => {
      setBusy(true)
      setError(null)
      try {
        setSide(
          await kithSide(info.id, 'hide/', { method: 'PUT', body: JSON.stringify({ hidden }) })
        )
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [info.id, setSide]
  )
  const press = (hidden: boolean) => (
    <Button native size="sm">
      <button type="button" className="lnk" disabled={busy} onClick={() => void hide(hidden)}>
        {hidden ? 'Hide this tab from everyone' : 'Show the tab to everyone'}
      </button>
    </Button>
  )
  // A campaign with no name yet: it is not asked for until it has one.
  if (!name.trim() && !info.kithCampaignId) return <KithWhyNot why="setup" gm />
  if (side === undefined) return <Asking />
  // Unread (Kith.town or this site away): its Kith section waits, the GM's control does not.
  const read: Side = 'table' in side ? side : { table: null }
  return (
    <>
      {read.table ? (
        <KithCard id={info.id} table={read.table} onSide={setSide}>
          {press(true)}
        </KithCard>
      ) : read.why ? (
        <KithWhyNot why={read.why} gm>
          {press(true)}
        </KithWhyNot>
      ) : (
        <section className="kith" aria-label="Kith.town">
          {read.hidden ? (
            <>
              <p className="says">
                You hid this tab from everyone in the campaign. Kith.town still keeps its schedule
                and recaps, and the X Card stays.
              </p>
              {press(false)}
            </>
          ) : read.off ? (
            <p className="says">You took this campaign off Kith.town. It plays on here alone.</p>
          ) : (
            <>
              {'failed' in side && <Unread why={side.failed} again={again} />}
              <div className="kith-foot">
                <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
                {press(true)}
              </div>
            </>
          )}
        </section>
      )}
      {error && <p className="live-error">{error}</p>}
    </>
  )
}
