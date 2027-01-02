/**
 * A campaign's Kith.town tab (docs/adr/006-kith-managed-tables.md), for its GM and its players
 * alike: all that is done through Kith.town is here, and nowhere else on the page. It holds the
 * kit's Kith section (`<st-campaign-card variant="member">`, the same on every site): the next
 * session and who is coming, the reader's answer, the Discord channel, what is coming up and the
 * last recaps (`/api/tables/<id>/kith/`, `src/server/kithTables.ts`). Kith.town keeps that schedule; the
 * campaign keeps its own seats and plays on without it, and the tab says why whenever Kith.town has
 * no campaign to show here. A campaign made here gets its Kith.town side on its own; an older
 * one its GM links (`LinkKith.tsx`).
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
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import { sawSection } from '../table/kithSection'
import type { TableInfo } from '../table/protocol'
import type { Campaign } from './campaign'
import { InvitePress } from './Invite'
import { LinkKith } from './LinkKith'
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

/** Such a read, for which the site takes no Discord channel from another campaign (`src/server/kithTables.ts`). */
const ASKED_AGAIN = '?again'

/**
 * The table's Kith.town side: the Kith table; `why`, the card's reason for no table.
 */
type Side = {
  table: ManagedTable | null
  why?: CampaignCardWaiting
  /** The live table of the concluded campaign this one follows, where the reader was in it too. */
  follows?: string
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
    why?: CampaignCardWaiting
    follows?: string
    errorMessage?: string
  }
  if (!res.ok)
    throw new Error(said.errorMessage ?? `Kith.town could not be reached (${res.status})`)
  return {
    table: said.table ?? null,
    ...(said.why === undefined ? {} : { why: said.why }),
    ...(said.follows === undefined ? {} : { follows: said.follows })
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
 * The Kith.town side of live table `id`, named `name`: what was last read of it, read again behind
 * that, and once more when it is renamed. The page reads it, not the tab, which is told what it has
 * to say on its name before it is opened.
 */
export function useKith(
  id: string | null,
  name: string | undefined,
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
      // None: Kith.town could not be reached, or is still being set up, which says nothing.
      if (side.table) sawSection({ id, campaignId })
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
  // Unread too: the connection may be back.
  const kept = shown || (side !== undefined && ('why' in side || 'failed' in side))
  /** The name the side was last read under. */
  const readAs = useRef<{ id: string; name: string } | null>(null)
  useEffect(() => {
    if (id === null) return
    if (name !== undefined && readAs.current?.id !== id) readAs.current = { id, name }
    if (!kept) return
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
    // Renamed, its name on Kith.town is another one too.
    if (name !== undefined && readAs.current?.name !== name) {
      readAs.current = { id, name }
      look()
    }
    const timer = setInterval(look, ASKED_AGAIN_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [kept, shown, id, name, setSide])
  return { side, setSide, again }
}

/** What the tab says on its own name: the next session still asks the reader whether they come. */
export function answerWanted({ side }: Kith): string | undefined {
  const next = side && 'table' in side ? side.table?.next : undefined
  return next?.canAnswer && !next.myIntent ? 'The next session wants your answer' : undefined
}

/** While Kith.town is first asked. */
const Asking = () => (
  <p className="says" role="status">
    Asking Kith.town…
  </p>
)

/**
 * A campaign goes on Kith.town after its GM opens it here, once it has a name and its GM has signed
 * in there: often a minute, but nobody can promise when. An older one its GM links (`LinkKith.tsx`).
 */
const NOT_THERE_YET = {
  gm: 'This campaign isn’t on Kith.town yet.',
  unnamed: 'This campaign isn’t on Kith.town yet. Give it a name first.',
  player: 'This campaign isn’t on Kith.town yet. Ask your GM to link it, on their Kith.town tab.'
}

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
  if (side.why) return <KithWhyNot why={side.why} />
  return <p className="says">This campaign isn’t on Kith.town.</p>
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
  to = 'player',
  children
}: {
  why: CampaignCardWaiting
  to?: keyof typeof NOT_THERE_YET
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
        pendingLabel={NOT_THERE_YET[to]}
        unseatedLabel={to === 'player' ? NOT_SHOWN.player : NOT_SHOWN.gm}
      />
      {children}
    </section>
  )
}

/** Brings a message into view as it is drawn: a reader scrolled to the answer buttons is past it. */
const intoView = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' })

function KithCard({
  id,
  table,
  onSide
}: {
  id: string
  table: ManagedTable
  onSide: (side: Side) => void
}) {
  useEffect(() => {
    void define()
  }, [])
  const [error, setError] = useState<string | null>(null)
  // Shown as picked while it saves. One picked meanwhile is sent after it, the last pick alone.
  const [picked, setPicked] = useState<CampaignCardAnswerDetail['answer'] | null>(null)
  const saving = useRef(false)
  const waiting = useRef<{ sessionId: string; intent: string } | null>(null)
  const next = table.next
  const onStAnswer = useCallback(
    async (event: CustomEvent<CampaignCardAnswerDetail>) => {
      if (next === null) return
      const { answer } = event.detail
      waiting.current = { sessionId: next.sessionId, intent: answer }
      setPicked(answer)
      if (saving.current) return
      saving.current = true
      while (waiting.current) {
        const body = JSON.stringify(waiting.current)
        waiting.current = null
        setError(null)
        try {
          const after = await kithSide(id, 'answer/', { method: 'PUT', body })
          if (after.table !== null) onSide(after)
        } catch (e) {
          setError((e as Error).message)
        }
      }
      saving.current = false
      setPicked(null)
    },
    [id, next, onSide]
  )
  const campaign = memberCampaign(table)
  return (
    <section className="kith" aria-label="Kith.town">
      {/* Over the card: under it, a long recap would put this off the screen from the buttons. */}
      {error && (
        <p ref={intoView} className="live-error" role="alert">
          {error}
        </p>
      )}
      <CampaignCard
        variant="member"
        campaign={picked ? { ...campaign, answer: picked } : campaign}
        onStAnswer={onStAnswer}
      />
    </section>
  )
}

/** The tab for the GM: what it will hold, until their campaign is open to players. */
export function CampaignKith({ c, kith }: { c: Campaign; kith: Kith }) {
  return (
    <OnceOpen
      c={c}
      soon={
        <section className="kith soon" aria-label="Kith.town">
          <p className="says">
            Kith.town keeps a campaign’s schedule, who is coming and its recaps. They show here once
            you invite players.
          </p>
          <InvitePress c={c} brief />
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
  return useKith(
    info && (info.kithCampaignId || c.name.trim()) ? info.id : null,
    c.name,
    info ?? {}
  )
}

/**
 * The kit's Kith section once Kith.town links the table, as its players see it too: a GM can't take
 * a campaign off Kith.town, where every campaign is kept, nor hide it here. One that isn't there yet they can link.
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
  // Not on Kith.town yet: its side is being set up after the table opened, so read again.
  const waiting = side !== undefined && 'table' in side && side.table === null
  useEffect(() => {
    if (!waiting) return
    let live = true
    const read = () =>
      kithSide(info.id, '').then(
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
  // A campaign with no name yet: it is not asked for until it has one.
  if (!name.trim() && !info.kithCampaignId) return <KithWhyNot why="setup" to="unnamed" />
  if (side === undefined) return <Asking />
  if ('failed' in side)
    return (
      <section className="kith" aria-label="Kith.town">
        <Unread why={side.failed} again={again} />
      </section>
    )
  if (side.table) return <KithCard id={info.id} table={side.table} onSide={setSide} />
  if (side.why)
    return (
      <KithWhyNot why={side.why} to="gm">
        <LinkKith info={info} name={name} />
      </KithWhyNot>
    )
  return (
    <section className="kith" aria-label="Kith.town">
      <p className="says">This campaign’s schedule is kept somewhere else.</p>
    </section>
  )
}
