/**
 * A live table run on Kith.town (docs/adr/006-kith-managed-tables.md): a table
 * made here gets its Kith.town side on its own, so nobody pastes or links
 * anything. Linked, everyone at it sees the kit's Kith section
 * (`<st-campaign-card variant="member">`, the same on every site): the next
 * session and who is coming, their answer, the Discord channel, what is coming
 * up and the last recap (`/api/tables/<id>/kith/`, `src/server/kith.ts`). Kith.town
 * keeps that schedule; this table keeps its own seats and plays on without it,
 * and the section says why whenever Kith.town has no campaign to show here.
 *
 * Kith.town also keeps its recaps: the last few played sessions show with what
 * was written. The stop sign needs none of this (`table/stop.tsx`).
 * Kith's times are unix seconds.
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
import { useCallback, useEffect, useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import { hadSection, isFolded, keepFolded, sawSection } from '../table/kithSection'
import type { TableInfo } from '../table/tables'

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

/** Each table's side as last read, by reader and table, so coming back to a tab draws it at once. */
const lastRead = new Map<string, Side>()

const readerOf = (id: string) => {
  const session = sessionState()
  return `${session.status === 'signedIn' ? session.account.account : ''}/${id}`
}

/**
 * The Kith.town side of live table `id`: what was last read of it, read again
 * behind that; undefined until first read, or the reason it could not be read.
 */
function useKith(id: string, campaignId?: string) {
  const [side, setShown] = useState<Side | { failed: string } | undefined>(() =>
    lastRead.get(readerOf(id))
  )
  const saves = useRef(0)
  const asks = useRef(0)
  const setSide = useCallback(
    (read: Side) => {
      saves.current++
      lastRead.set(readerOf(id), read)
      // Neither: Kith.town could not be reached, or is still being set up, which says nothing.
      if (read.hidden || read.off) sawSection({ id, campaignId }, false)
      else if (read.table) sawSection({ id, campaignId }, true)
      setShown(read)
    },
    [id, campaignId]
  )
  useEffect(() => {
    let live = true
    const before = saves.current
    kithSide(id, '').then(
      // Something saved while this was read is the newer answer. An empty one still replaces
      // the last: a player taken off the table is told the same as when Kith.town is away.
      read => live && saves.current === before && setSide(read),
      (e: unknown) => live && setShown(was => was ?? { failed: (e as Error).message })
    )
    return () => {
      live = false
    }
  }, [id, setSide])
  // A schedule changes on Kith.town while this page stays open, and Kith.town may be away
  // or this campaign not there yet: read again now and then, and as the reader comes back.
  const shown = side !== undefined && 'table' in side && side.table !== null
  // Hidden too: its GM may show it again.
  const kept = shown || (side !== undefined && ('why' in side || 'hidden' in side))
  useEffect(() => {
    if (!kept) return
    let live = true
    const again = () => {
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
    const timer = setInterval(again, ASKED_AGAIN_MS)
    document.addEventListener('visibilitychange', again)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', again)
    }
  }, [kept, shown, id, setSide])
  return [side, setSide] as const
}

/** What the GM reads in place of a section they hid. */
function HiddenNote() {
  return (
    <p className="live-line">
      You hid the Kith.town section, for everyone in this campaign. Kith.town still keeps its
      schedule and recaps, and the X Card stays.
    </p>
  )
}

/** The GM's control over the section: `hidden` is what pressing it makes it. */
function HideToggle({
  hidden,
  disabled,
  onPress
}: {
  hidden: boolean
  disabled: boolean
  onPress?: () => void
}) {
  return (
    <Button native size="sm">
      <button type="button" className="mini" disabled={disabled} onClick={onPress}>
        {hidden ? 'Hide the Kith.town section' : 'Show the Kith.town section'}
      </button>
    </Button>
  )
}

/** The section's place while Kith.town is first read, so it lands without pushing the page down. */
export function KithWait({
  gm = false,
  hidden = false,
  folded = false
}: {
  gm?: boolean
  hidden?: boolean
  folded?: boolean
}) {
  if (hidden)
    return (
      <div className="live-kith is-waiting" aria-hidden="true">
        <HiddenNote />
        <HideToggle hidden={false} disabled />
      </div>
    )
  return (
    <div
      className={`live-kith-wait${gm ? ' is-gm' : ''}${folded ? ' is-folded' : ''}`}
      aria-hidden="true"
    />
  )
}

/**
 * The kit's Kith section for live table `id`, for its GM or a seated player:
 * its place is held until Kith.town's table is read, a line's worth for one not `linked`
 * there. An answer goes to Kith.town through
 * this site, and the card shows what was saved.
 */
export function KithPanel({ id, linked = true }: { id: string; linked?: boolean }) {
  const [side, setSide] = useKith(id)
  if (side === undefined)
    return hadSection(id) === false ? null : <KithWait folded={!linked || isFolded(id)} />
  if (!('table' in side)) return null
  if (side.table) return <KithCard id={id} table={side.table} onSide={setSide} />
  return side.why ? <KithWhyNot why={side.why} says={side.says} /> : null
}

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

/** The section with no campaign to show, and why. */
function KithWhyNot({
  why,
  says,
  gm = false
}: {
  why: CampaignCardWaiting
  says?: string | undefined
  gm?: boolean
}) {
  useEffect(() => {
    void define()
  }, [])
  return (
    <section className="live-kith-card" aria-label="Kith.town">
      <CampaignCard
        variant="member"
        waiting={why}
        pendingLabel={NOT_THERE_YET}
        unseatedLabel={says ? `${says} ${STILL_WORKS}` : gm ? NOT_SHOWN.gm : NOT_SHOWN.player}
      />
      <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
    </section>
  )
}

function KithCard({
  id,
  campaignId,
  table,
  onSide
}: {
  id: string
  /** The GM's campaign, on their own page. */
  campaignId?: string
  table: ManagedTable
  onSide: (side: Side) => void
}) {
  useEffect(() => {
    void define()
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Folded, it stays folded on this device until it is opened again.
  const [closed, setClosed] = useState(() => isFolded(id))
  const onStToggle = useCallback(
    (event: CustomEvent<{ readonly open: boolean }>) => {
      setClosed(!event.detail.open)
      keepFolded({ id, campaignId }, !event.detail.open)
    },
    [id, campaignId]
  )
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
    <section className="live-kith-card" aria-label="Kith.town">
      <CampaignCard
        variant="member"
        campaign={memberCampaign(table)}
        closed={closed}
        onStAnswer={onStAnswer}
        onStToggle={onStToggle}
      />
      {error && <p className="live-error">{error}</p>}
      <ManagedBy target="_blank" href={table.url}>
        Powered by Kith.town
      </ManagedBy>
    </section>
  )
}

/**
 * The GM's Kith.town side of their table: the kit's Kith section once Kith.town
 * links it, and their one control, hiding that section from every page here or
 * showing it again (Jrvs, Dec 16: a GM can't take a table off Kith.town, where
 * every campaign is kept, only hide its section). Nothing to link by hand: a
 * table made here gets its Kith.town side on its own.
 */
export function KithLink({ info, name }: { info: TableInfo; name: string }) {
  const [side, setSide] = useKith(info.id, info.campaignId)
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
  if (side === undefined)
    return info.kithCampaignId === undefined ? null : (
      <KithWait gm hidden={hadSection(info.id) === false} folded={isFolded(info.id)} />
    )
  // Unread (Kith.town or this site away): its Kith section waits, the GM's control does not.
  const read: Side = 'table' in side ? side : { table: null }
  const toggle = (hidden: boolean) => (
    <HideToggle hidden={hidden} disabled={busy} onPress={() => void hide(hidden)} />
  )
  return (
    <div className="live-kith">
      {'failed' in side && <p className="live-error">{side.failed}</p>}
      {read.hidden ? (
        <>
          <HiddenNote />
          {toggle(false)}
        </>
      ) : (
        <>
          {read.table ? (
            <KithCard
              id={info.id}
              campaignId={info.campaignId}
              table={read.table}
              onSide={setSide}
            />
          ) : read.off ? (
            <p className="live-line">
              You took this campaign off Kith.town. It plays on here alone.
            </p>
          ) : read.why ? (
            <KithWhyNot why={read.why} gm />
          ) : (
            <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
          )}
          {!read.off && toggle(true)}
        </>
      )}
      {error && <p className="live-error">{error}</p>}
    </div>
  )
}
