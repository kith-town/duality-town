/**
 * The stop sign at a live table: anybody at it, any time, no reason asked.
 * Pressing it (`StopSign`) pauses the game on every open screen of the table
 * (`StopNotice`) and tells its Discord, never saying who; only the GM is told.
 * It needs nothing from Kith.town, so every table has it
 * (`src/server/stop.ts`). It asks once, so a stray tap sends nothing.
 */
import { Button } from 'kithtown/ui/react/button'
import { Confirm } from 'kithtown/ui/react/confirm'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { sessionState, subscribeSession } from '../lib/auth/session'
import type { StopPressed, TableSnapshot } from './protocol'
import { type TableState, useTable } from './socket'

/** Pressed, or with `lift` the pause that went up then taken down. */
async function send(id: string, lift?: number): Promise<StopPressed | null> {
  const method = lift === undefined ? 'POST' : 'DELETE'
  const [offline, refused] =
    method === 'POST'
      ? [
          'The stop sign didn’t go through: you’re not connected. Please tell the table yourself, out loud',
          'The stop sign didn’t go through. Please tell the table yourself, out loud'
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

/**
 * The tables this person is being asked to stop. Not each button's own: a page
 * still opening swaps its button for another, and the question stays up.
 */
const questions = new Set<string>()
const buttons = new Map<string, number>()
function ask(id: string, open: boolean) {
  if (open === questions.has(id)) return
  if (open) questions.add(id)
  else questions.delete(id)
  for (const f of listeners) f()
}
/** Counts a button in; gone with no other in its place, its question goes too. */
function holdButton(id: string): () => void {
  buttons.set(id, (buttons.get(id) ?? 0) + 1)
  return () => {
    buttons.set(id, (buttons.get(id) ?? 1) - 1)
    setTimeout(() => {
      if (!buttons.get(id)) ask(id, false)
    })
  }
}

/** What pressing it does, said before it is pressed. */
const stopMeans = (table: TableSnapshot | null): string =>
  `${table?.name ? `This pauses ${table.name}. ` : ''}Everyone at the table sees that the game is paused, on this site and in its Discord channel if it has one. Nobody at the table is told it was you${
    table?.you.role === 'gm' ? '' : ', except your GM'
  }. A campaign on Kith.town keeps a note there of who pressed it. You don’t have to say why.`

/** Whether this person left the table, or it closed. */
const over = ({ status }: TableState): boolean => status === 'ended' || status === 'refused'

/**
 * The control, for the GM or a seated player of a table they are known to be
 * at. It presses over HTTP, so a table still out of reach here has it too.
 * `named` where a page has one for more than one table.
 */
export function StopSign({ id, named = false }: { id: string; named?: boolean }) {
  const state = useTable(id)
  const up = state.table?.stop?.at ?? 0
  const asking = useSyncExternalStore(subscribeSaid, () => questions.has(id))
  useEffect(() => holdButton(id), [id])
  const [busy, setBusy] = useState(false)
  if (over(state)) return null
  const press = () => {
    ask(id, false)
    setBusy(true)
    say(id, null)
    send(id)
      .then(
        stop => stop && say(id, { text: stopSaid(stop), at: stop.at, before: up }),
        (e: Error) => say(id, { text: `${e.message}.`, at: null, before: up })
      )
      .finally(() => setBusy(false))
  }
  return (
    <>
      <Button native size="sm" variant="danger">
        <button
          type="button"
          className="mini danger stop-sign"
          // Up already, a press still tries Discord again, where that is due.
          disabled={busy}
          onClick={() => ask(id, true)}
        >
          Stop sign{named && `: ${state.table?.name || 'Untitled campaign'}`}
        </button>
      </Button>
      <Confirm
        open={asking}
        heading="Press the stop sign?"
        message={stopMeans(state.table)}
        confirmLabel="Yes, stop the game"
        cancelLabel="Not now"
        danger
        onStConfirm={press}
        onStCancel={() => ask(id, false)}
      />
    </>
  )
}

/**
 * The pause, over any page of table `id` while the stop sign is up. It says
 * nothing of who pressed it. The GM can ask, away from the players' eyes: a
 * GM's screen is often one the table can see.
 */
export function StopNotice({ id, named = false }: { id: string; named?: boolean }) {
  const state = useTable(id)
  const { status, table } = state
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The pause and names the GM asked to see: another who presses since stays unsaid. */
  const [shown, setShown] = useState<string | null>(null)
  /** The pause taken down from here, before this screen hears that it is. */
  const [lifted, setLifted] = useState(0)
  const press = useSyncExternalStore(subscribeSaid, () => said.get(id) ?? null)
  const stop = table?.stop?.at === lifted ? null : table?.stop
  // A press that failed is over once a pause goes up after it all the same.
  useEffect(() => {
    if (status === 'live' && stop && press?.at === null && press.before !== stop.at) say(id, null)
  }, [status, stop, press, id])
  // Until this screen hears of the pause (it may be reconnecting, or nothing
  // took it), whoever pressed it still reads what came of it.
  if (over(state)) return null
  if (!stop)
    return press && (press.at === null || press.at > (table?.stopOver ?? 0)) ? (
      <section className="stop-notice" role="alert" aria-label="Stop sign">
        <p>{press.text}</p>
        <p className="stop-notice-acts">
          <Button native size="sm">
            <button type="button" className="mini" onClick={() => say(id, null)}>
              OK
            </button>
          </Button>
        </p>
      </section>
    ) : null
  const names = `${stop.at} ${stop.by}`
  const lift = () => {
    setBusy(true)
    setError(null)
    send(id, stop.at)
      .then(() => {
        setLifted(stop.at)
        say(id, null)
      })
      .catch((e: Error) => setError(`${e.message}. Try again in a moment.`))
      .finally(() => setBusy(false))
  }
  return (
    <section className="stop-notice" role="alert" aria-label="Stop sign">
      <p>
        <b>Stop sign: {named && table?.name ? `${table.name} is` : 'the game is'} paused.</b> Step
        out of character and check in with each other. Nobody needs to say why.
      </p>
      {stop.by !== undefined && shown === names && (
        <p>{stop.by} pressed it. Only you can see this: check in with them privately.</p>
      )}
      {press && (press.at === null || press.at === stop.at) && <p>{press.text}</p>}
      {error && <p>{error}</p>}
      {(stop.mayLift || stop.by !== undefined) && (
        <p className="stop-notice-acts">
          {stop.mayLift && (
            <Button native size="sm">
              <button type="button" className="mini" disabled={busy} onClick={lift}>
                Resume play
              </button>
            </Button>
          )}
          {stop.by !== undefined && (
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                onClick={() => setShown(shown === names ? null : names)}
              >
                {shown === names ? 'Hide who pressed it' : 'Show me who pressed it'}
              </button>
            </Button>
          )}
        </p>
      )}
    </section>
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
