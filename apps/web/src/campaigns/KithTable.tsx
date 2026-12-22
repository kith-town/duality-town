/**
 * A live table run on Kith.town (docs/adr/006-kith-managed-tables.md): a table
 * made here gets its Kith.town side on its own, so nobody pastes or links
 * anything. Linked, everyone at it sees the kit's Kith section
 * (`<st-campaign-card variant="member">`, the same on every site): the next
 * session and who is coming, their answer, the Discord channel, what is coming
 * up and the last recap (`/api/tables/<id>/kith/`, `src/server/kith.ts`). Kith.town
 * keeps that schedule; this table keeps its own seats and plays on without it,
 * so nothing shows while Kith.town is unread or unreachable.
 *
 * Kith also runs the table's stop sign (`StopSign`), for every site alike, and
 * keeps its recaps: the last few played sessions show with what was written.
 * Kith's times are unix seconds.
 */

import type { ManagedTable } from 'kithtown/client'
import {
  CampaignCard,
  type CampaignCardAnswerDetail,
  memberCampaign
} from 'kithtown/kith/ui/react/campaign-card'
import { ManagedBy } from 'kithtown/kith/ui/react/managed-by'
import { Button } from 'kithtown/ui/react/button'
import { Confirm } from 'kithtown/ui/react/confirm'
import { useCallback, useEffect, useState } from 'react'
import type { TableInfo } from '../table/tables'

/** Loads the kit's element; a failed load (a stale deploy) leaves the wrapper's plain host. */
function define(): Promise<unknown> {
  return import('kithtown/kith/ui/campaign-card').catch(() => undefined)
}

/** How long after a table opens its Kith.town side is read again, once it may be set up. */
const SETUP_SETTLES_MS = 5_000

/**
 * The table's Kith.town side: the Kith table; `off`, its GM took it off Kith.town
 * (as the page allowed before); `hidden`, its GM hid the section (still run there).
 */
type Side = { table: ManagedTable | null; off?: true; hidden?: true; stop?: true }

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
    stop?: boolean
    errorMessage?: string
  }
  if (!res.ok)
    throw new Error(said.errorMessage ?? `Kith.town could not be reached (${res.status})`)
  return {
    table: said.table ?? null,
    ...(said.off === true ? { off: true as const } : {}),
    ...(said.hidden === true ? { hidden: true as const } : {}),
    ...(said.stop === true ? { stop: true as const } : {})
  }
}

/**
 * The Kith.town side of live table `id`, read once: undefined until read, or
 * the reason it could not be read.
 */
function useKith(id: string) {
  const [side, setSide] = useState<Side | { failed: string } | undefined>(undefined)
  useEffect(() => {
    let live = true
    kithSide(id, '').then(
      read => live && setSide(read),
      (e: unknown) => live && setSide({ failed: (e as Error).message })
    )
    return () => {
      live = false
    }
  }, [id])
  return [side, setSide] as const
}

/**
 * The kit's Kith section for live table `id`, for its GM or a seated player:
 * nothing until Kith.town's table is read. An answer goes to Kith.town through
 * this site, and the card shows what was saved.
 */
export function KithPanel({ id }: { id: string }) {
  const [side, setSide] = useKith(id)
  if (!side || !('table' in side)) return null
  // Hidden by the GM: the section goes, the stop sign stays for whoever Kith counts at the table.
  if (side.hidden) return side.stop ? <HiddenStopSign id={id} /> : null
  return side.table ? <KithCard id={id} table={side.table} onSide={setSide} /> : null
}

/**
 * The stop sign on its own, for a campaign dashboard's tabs away from its home
 * (where the Kith.town section carries it): whoever Kith.town counts at live
 * table `id` can press it from any tab. Nothing until Kith.town is read.
 */
export function KithStopSign({ id, name }: { id: string; name: string }) {
  const [side] = useKith(id)
  if (!side || !('table' in side)) return null
  const at = side.hidden ? side.stop : side.table && (side.table.member || side.table.runs)
  if (!at) return null
  return (
    <div className="live-kith">
      <StopSign id={id} name={name} />
    </div>
  )
}

/** The stop sign alone, where the GM hid the Kith.town section: a safety tool stays. */
function HiddenStopSign({ id }: { id: string }) {
  return (
    <div className="live-kith">
      <StopSign id={id} name={null} />
    </div>
  )
}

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
    <section className="live-kith-card" aria-label="Kith.town">
      <CampaignCard variant="member" campaign={memberCampaign(table)} onStAnswer={onStAnswer} />
      {error && <p className="live-error">{error}</p>}
      {(table.member || table.runs) && <StopSign id={id} name={table.name} />}
      <ManagedBy target="_blank" href={table.url}>
        Powered by Kith.town
      </ManagedBy>
    </section>
  )
}

/**
 * The stop sign, pressed on Kith: anybody at the table, any time, no reason
 * asked. Kith posts the alert in the table's Discord without your name and
 * tells whoever runs the campaign it was you. It asks once, so a stray tap sends
 * nothing.
 */
function StopSign({ id, name }: { id: string; name: string | null }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const press = async () => {
    setAsking(false)
    setBusy(true)
    setSaid(null)
    try {
      const res = await fetch(`/api/tables/${id}/kith/stop/`, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store'
      })
      const body = (await res.json().catch(() => ({}))) as {
        stop?: { posted: boolean; unconfirmed: boolean }
        errorMessage?: string
      }
      if (!res.ok || !body.stop)
        throw new Error(body.errorMessage ?? 'Kith.town couldn’t be reached')
      setSaid({
        ok: true,
        text:
          body.stop.posted || body.stop.unconfirmed
            ? 'Sent. The table has been told, without your name. Take whatever time you need.'
            : 'Sent. Kith.town will keep trying Discord, so please tell the table yourself too.'
      })
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <span slot="actions" style={{ display: 'contents' }}>
      <Button native size="sm" variant="danger">
        <button type="button" className="mini" disabled={busy} onClick={() => setAsking(true)}>
          Stop sign
        </button>
      </Button>
      {said && <span className={said.ok ? undefined : 'live-error'}>{said.text}</span>}
      <Confirm
        open={asking}
        heading="Press the stop sign?"
        message={`Kith.town posts an alert in ${name === null ? 'the table' : name}’s Discord without your name, and tells whoever runs the campaign it was you. You don’t have to say why.`}
        confirmLabel="Yes, send it"
        cancelLabel="Not now"
        danger
        onStConfirm={() => void press()}
        onStCancel={() => setAsking(false)}
      />
    </span>
  )
}

/**
 * The GM's Kith.town side of their table: the kit's Kith section once Kith.town
 * links it, and their one control, hiding that section from every page here or
 * showing it again (Jrvs, Dec 16: a GM can't take a table off Kith.town, where
 * every campaign is kept, only hide its section). Nothing to link by hand: a
 * table made here gets its Kith.town side on its own.
 */
export function KithLink({ info }: { info: TableInfo }) {
  const [side, setSide] = useKith(info.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Not on Kith.town yet: its side is being set up after the table opened, so read once more.
  const waiting =
    side !== undefined && 'table' in side && side.table === null && !side.off && !side.hidden
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => {
      kithSide(info.id, '').then(
        read => {
          if (read.table !== null || read.off) setSide(read)
        },
        () => undefined
      )
    }, SETUP_SETTLES_MS)
    return () => clearTimeout(timer)
  }, [waiting, info.id, setSide])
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
  if (side === undefined) return null
  // Unread (Kith.town or this site away): its Kith section waits, the GM's control does not.
  const read: Side = 'table' in side ? side : { table: null }
  const toggle = (hidden: boolean) => (
    <Button native size="sm">
      <button type="button" className="mini" disabled={busy} onClick={() => void hide(hidden)}>
        {hidden ? 'Hide the Kith.town section' : 'Show the Kith.town section'}
      </button>
    </Button>
  )
  return (
    <div className="live-kith">
      {'failed' in side && <p className="live-error">{side.failed}</p>}
      {read.hidden ? (
        <>
          <p className="live-line">
            You hid the Kith.town section, for everyone in this campaign. Kith.town still keeps its
            schedule and recaps, and the stop sign stays.
          </p>
          {read.stop && <StopSign id={info.id} name={info.name} />}
          {toggle(false)}
        </>
      ) : (
        <>
          {read.table ? (
            <KithCard id={info.id} table={read.table} onSide={setSide} />
          ) : read.off ? (
            <p className="live-line">
              You took this campaign off Kith.town. It plays on here alone.
            </p>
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
