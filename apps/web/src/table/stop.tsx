/**
 * The stop sign at a live table, which this site calls the X-Card: anybody at it, any time, no reason asked. The
 * button and the pause are the ones every site shows (the kit's), and Kith.town
 * runs it (`src/server/stop.ts`). Pressing it pauses the game on every open
 * screen of the campaign and tells its Discord, never saying who; only the GM is
 * told. A campaign Kith.town doesn't have, or one it can't be reached for, has it too.
 */
import { Button } from 'kithtown/ui/react/button'
import { StopNotice } from 'kithtown/ui/react/stop-notice'
import { StopSign } from 'kithtown/ui/react/stop-sign'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Afloat } from '../lib/Afloat'
import { sessionState, subscribeSession } from '../lib/auth/session'
import type { StopPressed } from './protocol'
import { type TableState, useTable, useTablesLive } from './socket'

/** Pressed, or with `lift` the pause that went up then taken down. */
async function send(id: string, lift?: number): Promise<StopPressed | null> {
  const method = lift === undefined ? 'POST' : 'DELETE'
  const [offline, refused] =
    method === 'POST'
      ? [
          'The X-Card didn’t go through: you’re not connected. Please tell the table yourself, out loud',
          'The X-Card didn’t go through. Please tell the table yourself, out loud'
        ]
      : ['Couldn’t resume play: you’re not connected', 'Couldn’t resume play']
  let res: Response
  try {
    res = await fetch(`/api/tables/${id}/stop/${lift === undefined ? '' : `?at=${lift}`}`, {
      method,
      credentials: 'same-origin',
      // It still goes out where they close the page right after pressing.
      keepalive: true,
      cache: 'no-store'
    })
  } catch {
    throw new Error(offline)
  }
  const body = (await res.json().catch(() => null)) as {
    stop?: StopPressed
    errorMessage?: string
  } | null
  // Why a press failed matters less than that it did.
  if (method === 'POST' && !body?.stop) throw new Error(refused)
  if (!res.ok) throw new Error(body?.errorMessage ?? refused)
  return body?.stop ?? null
}

/** What the press came to, for whoever pressed it: only what is known to have happened. */
export function stopSaid(stop: StopPressed): string {
  if (stop.at !== null && stop.posted)
    return 'Sent. Every open screen and the table’s Discord show the pause, without your name. Take whatever time you need.'
  if (stop.at !== null && stop.unconfirmed)
    return 'Sent. Every open screen shows the pause, without your name. Discord hasn’t confirmed its alert, so anyone away from this site may not know yet.'
  if (stop.at !== null && stop.trying)
    return 'Sent. Every open screen shows the pause, without your name. It hasn’t reached Discord yet: Kith.town keeps trying, so tell anyone away from this site yourself.'
  if (stop.at !== null)
    return 'Sent. Every open screen shows the pause, without your name. Anyone who doesn’t have this site open won’t see it, so tell them yourself.'
  if (stop.posted)
    return 'Sent to the table’s Discord, without your name. This site couldn’t show it, so tell anyone who isn’t there.'
  if (stop.trying)
    return 'Kith.town has it, but it hasn’t reached the table yet. Please tell them yourself too.'
  return 'This site couldn’t show it, and Discord hasn’t confirmed its alert. Please tell them yourself too.'
}

/** What this browser's last press at each table came to: the button sends, the notice says. */
type Said = {
  text: string
  /** The pause it put up; `null` where it failed. */
  at: number | null
  /** The pause up on this screen when it was pressed; 0 for none. */
  before: number
}
const said = new Map<string, Said>()
const listeners = new Set<() => void>()
const subscribeSaid = (f: () => void) => {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
function say(id: string, what: Said | null) {
  if (what) said.set(id, what)
  else said.delete(id)
  for (const f of listeners) f()
}

/** Whether this person left the table, or it closed. */
const over = ({ status }: TableState): boolean => status === 'ended' || status === 'refused'

/**
 * The stop sign of a page about these tables (more than one where a character
 * plays at several): the pause of each while it is up, and the red button that
 * floats on every page (`kithtown/ui/stop-sign`). It presses over HTTP, so a
 * table still out of reach here has it too.
 */
export function TableStop({ ids }: { ids: string[] }) {
  const tables = useTablesLive(ids).filter(({ state }) => !over(state))
  const [busy, setBusy] = useState(false)
  if (tables.length === 0) return null
  const press = (id: string) => {
    const before = tables.find(t => t.id === id)?.state.table?.stop?.at ?? 0
    setBusy(true)
    say(id, null)
    send(id)
      .then(
        stop => stop && say(id, { text: stopSaid(stop), at: stop.at, before }),
        (e: Error) => say(id, { text: `${e.message}.`, at: null, before })
      )
      .finally(() => setBusy(false))
  }
  const [first] = tables
  return (
    <>
      {tables.map(({ id }) => (
        <TablePaused key={id} id={id} named={tables.length > 1} />
      ))}
      <Afloat>
        <StopSign
          xCard
          game={first?.state.table?.name}
          games={
            tables.length > 1
              ? tables.map(({ id, state }) => ({
                  id,
                  name: state.table?.name || 'Untitled campaign'
                }))
              : undefined
          }
          runs={first?.state.table?.you.role === 'gm'}
          busy={busy}
          onStStop={event => {
            const id = event.detail.id ?? first?.id
            if (id) press(id)
          }}
        />
      </Afloat>
    </>
  )
}

/**
 * Keeps the pause's height on the page as `--pause`, for what sticks to the window's top under it.
 * `up`: which of the two notices is drawn, since one takes the other's place.
 */
function usePauseRoom(up: 'stop' | 'said' | null) {
  useEffect(() => {
    if (!up) return
    const { style } = document.documentElement
    const all = () => [...document.querySelectorAll<HTMLElement>('.stop-notice')]
    const measure = () => {
      const tall = Math.max(0, ...all().map(x => x.offsetHeight))
      if (tall) style.setProperty('--pause', `${tall}px`)
      else style.removeProperty('--pause')
    }
    const watch = new ResizeObserver(measure)
    for (const x of all()) watch.observe(x)
    return () => {
      watch.disconnect()
      measure()
    }
  }, [up])
}

/**
 * The pause, over any page of table `id` while the stop sign is up. It says
 * nothing of who pressed it. The GM can ask, away from the players' eyes: a
 * GM's screen is often one the table can see.
 */
function TablePaused({ id, named }: { id: string; named: boolean }) {
  const { status, table } = useTable(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  /** The pause taken down from here, before this screen hears that it is. */
  const [lifted, setLifted] = useState(0)
  const press = useSyncExternalStore(subscribeSaid, () => said.get(id) ?? null)
  const stop = table?.stop?.at === lifted ? null : table?.stop
  // A press that failed is over once a pause goes up after it all the same.
  useEffect(() => {
    if (status === 'live' && stop && press?.at === null && press.before !== stop.at) say(id, null)
  }, [status, stop, press, id])
  const heard = press && (press.at === null || press.at > (table?.stopOver ?? 0))
  usePauseRoom(stop ? 'stop' : heard ? 'said' : null)
  // Until this screen hears of the pause (it may be reconnecting, or nothing
  // took it), whoever pressed it still reads what came of it.
  if (!stop)
    return heard ? (
      <section className="stop-notice stop-said" role="alert" aria-label="X-Card">
        <p>{press.text}</p>
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => say(id, null)}>
            OK
          </button>
        </Button>
      </section>
    ) : null
  const lift = () => {
    setBusy(true)
    setError(undefined)
    send(id, stop.at)
      .then(() => {
        setLifted(stop.at)
        say(id, null)
      })
      .catch((e: Error) => setError(`${e.message}. Try again in a moment.`))
      .finally(() => setBusy(false))
  }
  return (
    <StopNotice
      xCard
      className="stop-notice"
      game={named ? table?.name || undefined : undefined}
      by={stop.by}
      mayLift={stop.mayLift}
      busy={busy}
      error={error}
      onStResume={lift}
    >
      {press && (press.at === null || press.at === stop.at) && <p>{press.text}</p>}
    </StopNotice>
  )
}

/** Table `id` for a signed-in player's own page off the campaign (the Builder's sheet). */
export function useMyTable(id: string | null | undefined): string | null {
  const signedIn = useSyncExternalStore(
    subscribeSession,
    () => sessionState().status === 'signedIn'
  )
  return signedIn && id ? id : null
}
