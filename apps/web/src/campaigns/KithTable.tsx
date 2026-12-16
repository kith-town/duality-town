/**
 * A live table run on Kith (docs/adr/006-kith-managed-tables.md): the Kith
 * table the GM linked it to, its next session and who is coming, and a
 * player's answer to that session (`/api/tables/<id>/kith/`, `src/server/kith.ts`).
 * Kith keeps that table's schedule; this table keeps its own seats and plays
 * on without Kith, so nothing shows while Kith is unread or unreachable.
 *
 * Kith also runs the table's stop sign (`StopSign`), for every site alike, and
 * keeps its recaps: the last few played sessions show with what was written.
 * Kith's times are unix seconds.
 */

import { kithCampaignUrl, type ManagedTable } from 'kithtown/client'
import { Button } from 'kithtown/ui/react/button'
import { Confirm } from 'kithtown/ui/react/confirm'
import { ManagedBy } from 'kithtown/ui/react/managed-by'
import { ManagedPanel } from 'kithtown/ui/react/managed-panel'
import { useCallback, useEffect, useState } from 'react'
import { refreshTables, type TableInfo } from '../table/tables'

type Intent = 'in' | 'maybe' | 'out'
const ANSWERS: readonly { intent: Intent; label: string }[] = [
  { intent: 'in', label: 'In' },
  { intent: 'maybe', label: 'Maybe' },
  { intent: 'out', label: 'Out' },
]

const SECOND = 1000

const when = (seconds: number) =>
  new Date(seconds * SECOND).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

async function kithCall(
  id: string,
  path: string,
  init: RequestInit = {},
): Promise<ManagedTable | null> {
  const res = await fetch(`/api/tables/${id}/kith/${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: init.body ? { 'content-type': 'application/json' } : undefined,
  })
  const said = (await res.json().catch(() => ({}))) as {
    table?: ManagedTable | null
    errorMessage?: string
  }
  if (!res.ok)
    throw new Error(said.errorMessage ?? `Kith.town could not be reached (${res.status})`)
  return said.table ?? null
}

/**
 * The Kith table for live table `id`, read once: undefined until read, null
 * with none to show. Its user keys it by the linked Kith table, so relinking
 * reads the new one.
 */
function useKith(id: string) {
  const [table, setTable] = useState<ManagedTable | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    kithCall(id, '').then(
      (t) => live && setTable(t),
      () => live && setTable(null),
    )
    return () => {
      live = false
    }
  }, [id])
  return [table, setTable] as const
}

/**
 * The panel: the table on Kith, its next session and tally, and (seated) your
 * answer. Render it keyed by the linked Kith table's id, and only when linked.
 */
export function KithPanel({ id }: { id: string }) {
  const [table, setTable] = useKith(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!table) return null
  const next = table.next
  const answer = async (intent: Intent) => {
    if (!next) return
    setBusy(true)
    setError(null)
    try {
      const after = await kithCall(id, 'answer/', {
        method: 'PUT',
        body: JSON.stringify({ sessionId: next.sessionId, intent }),
      })
      if (after !== null) setTable(after)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <ManagedPanel
      heading={table.name}
      href={table.url}
      target="_blank"
      when={next ? when(next.startsAt) : undefined}
      datetime={next ? new Date(next.startsAt * SECOND).toISOString() : undefined}
    >
      {next && `${next.tally.in} in, ${next.tally.maybe} maybe, ${next.tally.out} out.`}
      {error && <span className="live-error"> {error}</span>}
      <Recent table={table} />
      {next?.canAnswer && (
        <span slot="actions" style={{ display: 'contents' }}>
          {ANSWERS.map(({ intent, label }) => (
            <Button
              key={intent}
              native
              size="sm"
              variant={next.myIntent === intent ? 'primary' : undefined}
            >
              <button
                type="button"
                className="mini"
                aria-pressed={next.myIntent === intent}
                aria-label={`${label} for ${next.title}`}
                disabled={busy}
                onClick={() => void answer(intent)}
              >
                {label}
              </button>
            </Button>
          ))}
        </span>
      )}
      {(table.member || table.runs) && <StopSign id={id} name={table.name} />}
    </ManagedPanel>
  )
}

/** The last few played sessions on Kith, each with its recaps, when any were written. */
function Recent({ table }: { table: ManagedTable }) {
  const written = table.recent.filter((session) => session.recaps.length > 0)
  if (written.length === 0) return null
  return (
    <div className="live-recaps">
      {written.map((session) => (
        <section key={session.sessionId}>
          <h4>
            {session.title ??
              (session.number === null ? 'Last session' : `Session ${session.number}`)}
            {', '}
            <time dateTime={new Date(session.startsAt * SECOND).toISOString()}>
              {when(session.startsAt)}
            </time>
          </h4>
          {session.recaps.map((recap) => (
            <blockquote key={`${recap.author.id}-${recap.writtenAt}`}>
              <p>{recap.body}</p>
              <footer>{recap.author.name}</footer>
            </blockquote>
          ))}
        </section>
      ))}
    </div>
  )
}

/**
 * The stop sign, pressed on Kith: anybody at the table, any time, no reason
 * asked. Kith posts the alert in the table's Discord without your name and
 * tells whoever runs the table it was you. It asks once, so a stray tap sends
 * nothing.
 */
function StopSign({ id, name }: { id: string; name: string }) {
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
        cache: 'no-store',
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
            : 'Sent. Kith.town will keep trying Discord, so please tell the table yourself too.',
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
        message={`Kith.town posts an alert in ${name}’s Discord without your name, and tells whoever runs the table it was you. You don’t have to say why.`}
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
 * The GM's side: link the live table to a Kith table they run (its kith.town
 * address), see it, or unlink it. Unlinked, Kith's invitation. Key it by the
 * linked Kith table's id, so the address box follows what is saved.
 */
export function KithLink({ info }: { info: TableInfo }) {
  const linked = info.kithCampaignId !== undefined
  const [draft, setDraft] = useState(linked ? kithCampaignUrl(info.kithCampaignId ?? '') : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = useCallback(
    async (link: string | null) => {
      setBusy(true)
      setError(null)
      try {
        await kithCall(info.id, '', { method: 'PUT', body: JSON.stringify({ link }) })
        await refreshTables()
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [info.id],
  )
  return (
    <div className="live-kith">
      {linked ? <KithPanel id={info.id} /> : <ManagedBy target="_blank" />}
      <form
        className="live-invite"
        onSubmit={(e) => {
          e.preventDefault()
          void save(draft.trim() === '' ? null : draft)
        }}
      >
        <input
          type="url"
          inputMode="url"
          value={draft}
          placeholder="https://kith.town/table/campaign/…"
          aria-label="Kith Town table"
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button native size="sm">
          <button type="submit" className="mini" disabled={busy}>
            {linked && draft.trim() === '' ? 'Unlink' : 'Link'}
          </button>
        </Button>
      </form>
      {error && <p className="live-error">{error}</p>}
    </div>
  )
}
