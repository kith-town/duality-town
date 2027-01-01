/**
 * Players in a campaign (docs/adr/004-live-table.md): the GM invites players
 * with a link; they sign in, join and bring a character from the Builder, and
 * stay members until the GM removes them. Everyone sees the party, Fear and
 * countdowns as they change, through the campaign's live table (its room).
 *
 * The GM's campaign stays the one they edit (in this browser and their
 * account): `GmSync` keeps its name, Fear, countdowns and rules and the room's
 * the same (`roomSync.ts`), and folds the players' seats into the party. A player's
 * character stays theirs too, in the Builder, where alone it is marked: every
 * change goes to the room, and the campaign links to it.
 */

import { localDay } from 'kithtown'
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Character } from '../builder/character'
import { seatCharacters } from '../builder/party'
import { useCharacters } from '../builder/store'
import { Afloat } from '../lib/Afloat'
import { ask } from '../lib/ask'
import { SESSION_UNKNOWN, sessionState, subscribeSession } from '../lib/auth/session'
import { BY_SITE, hasAnswered } from '../lib/savedList'
import { useSignedOutHere, useWaited } from '../lib/settling'
import { hadSection } from '../table/kithSection'
import type { ClientMessage, TableInfo } from '../table/protocol'
import { stamp } from '../table/seat'
import { sendTo, useTable } from '../table/socket'
import { TableStop } from '../table/stop'
import { refreshTables, removeSeat, useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { follow, readAgreed, type Sent, seatedParty, step, writeAgreed } from './roomSync'
import { sessionToday, startToday } from './sessionLog'
import { updateCampaign } from './store'
import { campaignSync, useSyncStatus } from './sync'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/** The table the signed-in GM runs for campaign `c`, if they opened one. */
export function useCampaignTable(c: Campaign): TableInfo | null {
  const { tables } = useTables()
  return tables.find(t => t.role === 'gm' && t.campaignId === c.id) ?? null
}

export { seatCharacters }

/** The seats' characters for campaign `c`'s table, while it is open here. */
export function useSeats(c: Campaign): Map<string, Character> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(() => seatCharacters(table?.seats), [table])
}

/* ---------------------------------------------------------------- GM ---- */

/** How long the room has to hear from the Discord bot itself what the bot saved. */
const ROOM_HEARS_MS = 2000

/**
 * Keeps the room in step with the GM's campaign while any campaign screen is
 * open: what the GM changes here goes out, what changed on another device or in
 * Discord comes in, and seats come in as party members.
 */
export function GmSync({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)

  // Whether this device has read the account's copy in this visit.
  const sync = useSyncStatus()
  const [current, setCurrent] = useState(false)
  useEffect(() => {
    if (hasAnswered(sync)) setCurrent(true)
  }, [sync])

  // What this device sent and the room has not answered yet; a dropped connection may have lost it.
  const sent = useRef<Sent>({})
  useEffect(() => () => follow(c.id, null), [c.id])
  // Fear read from the account that the room did not have, after its moment to hear of it.
  const [waited, setWaited] = useState<number | null>(null)
  useEffect(() => {
    if (status !== 'live') {
      sent.current = {}
      follow(c.id, null)
    }
    if (!info || status !== 'live' || !table || table.you.role !== 'gm') return
    const mine = { name: c.name, fear: c.fear, countdowns: c.countdowns, rules: c.rules }
    const next = step(mine, table, readAgreed(c.id, info.id), sent.current, current, table.linked)
    writeAgreed(c.id, info.id, next.agreed)
    follow(c.id, next.agreed.fear !== undefined && next.sent.fear === undefined)
    const { name, countdowns, rules } = next.send
    let { fear } = next.send
    let moment: ReturnType<typeof setTimeout> | undefined
    if (fear !== undefined && fear !== waited && campaignSync.isSaved(c.id)) {
      // Not pressed here: the bot saves the Fear it gives, then tells the room. Sent now, it counts twice.
      const arrived = fear
      moment = setTimeout(() => setWaited(arrived), ROOM_HEARS_MS)
      fear = undefined
      delete next.sent.fear
    }
    const messages: ClientMessage[] = [
      ...(name !== undefined ? [{ type: 'name', name } as const] : []),
      ...(fear !== undefined ? [{ type: 'fear', fear } as const] : []),
      ...(countdowns !== undefined ? [{ type: 'countdowns', countdowns } as const] : []),
      ...(rules !== undefined ? [{ type: 'rules', rules } as const] : [])
    ]
    // What did not leave (the socket is being opened again) goes at the room's next word.
    const left = messages.map(m => sendTo(info.id, m))
    sent.current = left.every(Boolean) ? next.sent : {}
    if (Object.keys(next.adopt).length)
      updateCampaign(c.id, x => ({ ...x, ...next.adopt }), BY_SITE)
    return () => clearTimeout(moment)
  }, [info, status, table, current, waited, c.id, c.name, c.fear, c.countdowns, c.rules])

  // Linked to Kith.town since the list was read: its invite and its section are there now.
  const linked = table?.linked === true
  const listed = info?.kithCampaignId !== undefined
  useEffect(() => {
    if (linked && !listed) void refreshTables()
  }, [linked, listed])

  // The GM's own characters in the party carry the campaign's rules to their sheets.
  const characters = useCharacters()
  useEffect(() => {
    const linked = new Set(c.party.map(m => m.characterId).filter(Boolean))
    for (const ch of characters) {
      if (linked.has(ch.id)) stamp(ch.id, { id: c.id, table: null, name: c.name, rules: c.rules })
      else if (ch.campaign && ch.campaign.table === null && ch.campaign.id === c.id)
        stamp(ch.id, null)
    }
  }, [characters, c.id, c.name, c.rules, c.party])

  // Seats become party members.
  useEffect(() => {
    if (!table || status !== 'live') return
    const party = seatedParty(c.party, table.seats, account =>
      removing.has(seatKey(table.id, account))
    )
    for (const key of removing)
      if (
        key.startsWith(seatKey(table.id, '')) &&
        !table.seats.some(s => seatKey(table.id, s.accountId) === key)
      )
        removing.delete(key)
    if (party) updateCampaign(c.id, x => ({ ...x, party }), BY_SITE)
  }, [table, status, c.id, c.party])

  // The one part of it seen: the stop sign, over whichever campaign screen is open.
  return info ? <TableStop ids={[info.id]} /> : null
}

/** Whether players have joined campaign `c`: a copy brought in from a file names them with no table of theirs. */
export function useJoined(c: Campaign): boolean {
  const { loaded, error } = useTables()
  const info = useCampaignTable(c)
  // A list that could not be read says nothing of whether they left.
  return c.party.some(m => m.seat) && (info !== null || !loaded || error !== null)
}

/**
 * Whether campaign `c`'s live table, seen here before, is still being read: its
 * button keeps its place, so it doesn't arrive later and push the page down.
 */
export function useTableAwaited(c: Campaign): boolean {
  const { loaded } = useTables()
  const signedOut = useSignedOutHere()
  return !loaded && !signedOut && (hadSection(c.id) || c.party.some(m => m.seat))
}

/**
 * What a campaign has only once it is open to players, since the site keeps it for them all: until
 * then, or where it can't be read, why there is nothing yet.
 */
export function OnceOpen({
  c,
  soon,
  away,
  waiting,
  children
}: {
  c: Campaign
  /** Shown before the GM has invited anybody. */
  soon: ReactNode
  /** Said when this site can't be reached. */
  away: string
  /** Shown while it is read. */
  waiting: ReactNode
  children: (info: TableInfo) => ReactNode
}) {
  const { loaded, error } = useTables()
  const { status } = useSession()
  const signedOut = useSignedOutHere()
  // Offline the session never answers, and asks again on its own.
  const unknown = useWaited() && status === 'loading' && !signedOut
  const info = useCampaignTable(c)
  if (info) return children(info)
  if (error && !signedOut)
    return (
      <p className="says" role="alert">
        {away}{' '}
        <button type="button" className="lnk" onClick={() => void refreshTables()}>
          Try again
        </button>
      </p>
    )
  if (loaded || signedOut) return soon
  if (unknown)
    return (
      <p className="says" role="status">
        {SESSION_UNKNOWN}
      </p>
    )
  return waiting
}

/**
 * The GM starts a new session for the whole table: every player's sheet gets
 * its once-per-session uses back (and a Hope per Luckbringer), applied by the
 * player's own browser (`builder/sessions.ts`), so it can't be taken back and is
 * asked first. Today's session goes in the log unless one is logged already.
 */
export function StartSession({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const [said, setSaid] = useState<string | null>(null)
  // Said over the page's foot, so nothing on it moves; then it goes.
  useEffect(() => {
    if (!said) return
    const timer = setTimeout(() => setSaid(null), 8000)
    return () => clearTimeout(timer)
  }, [said])
  const awaited = useTableAwaited(c)
  // Until the table is read, whoever has joined is as the campaign has it.
  const seated = table
    ? table.seats.length > 0
    : (awaited || info !== null) && c.party.some(m => m.seat)
  // An ended table is never read, so its button would never come.
  if (!seated || (!table && (status === 'ended' || status === 'refused'))) return null
  const { number, started, logged } = sessionToday(c.sessions, localDay())
  const start = async () => {
    const sure = await ask({
      heading: started ? `Start session ${number} again?` : `Start session ${number}?`,
      message: started
        ? 'Every player’s once-per-session uses come back again, and the roll list is cleared.'
        : logged
          ? 'Every player’s once-per-session uses come back, and the roll list is cleared.'
          : 'Every player’s once-per-session uses come back, the roll list is cleared, and today goes in your session log.',
      confirmLabel: started ? 'Start again' : `Start session ${number}`,
      danger: false
    })
    if (!sure) return
    if (!info || !sendTo(info.id, { type: 'session' })) {
      setSaid('Not connected: try again in a moment.')
      return
    }
    updateCampaign(c.id, x => ({ ...x, sessions: startToday(x.sessions, localDay()) }))
    setSaid(
      started
        ? `Every player has their uses back again. Today is still session ${number}.`
        : `Session ${number} started: every player has their uses back.`
    )
  }
  return (
    <>
      <Button native>
        <button
          type="button"
          className={`${started ? 'mini' : 'go'}${table ? '' : ' held-place'}`}
          disabled={status !== 'live'}
          onClick={() => void start()}
        >
          {started ? (
            <>
              Session {number} started <small className="again">Start again</small>
            </>
          ) : (
            'Start session'
          )}
        </button>
      </Button>
      <Afloat>
        <p className="start-said" role="status">
          {said}
        </p>
      </Afloat>
    </>
  )
}

/** The seats this device's GM is removing: their characters leave with them. */
const removing = new Set<string>()
const seatKey = (table: string, account: string) => `${table}:${account}`

/** The GM removes a player from the table (their character leaves with them). Rejects when it did not happen. */
export async function removeFromTable(
  c: Campaign,
  info: TableInfo | null,
  accountId: string,
  /** Called just before they go from the page. */
  before?: () => void
): Promise<void> {
  if (info) {
    const key = seatKey(info.id, accountId)
    removing.add(key)
    try {
      await removeSeat(info.id, accountId)
    } catch (e) {
      removing.delete(key)
      throw e
    }
  }
  before?.()
  updateCampaign(c.id, x => ({ ...x, party: x.party.filter(m => m.seat !== accountId) }))
}

/** Whether Kith.town keeps campaign `c`, so changes to it are made there first. */
export function useLinked(c: Campaign): boolean {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return info?.kithCampaignId !== undefined || table?.linked === true
}

/** The players at campaign `c`'s table, by account: their name. */
export function usePlayers(c: Campaign): Map<string, { name: string }> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(
    () => new Map((table?.seats ?? []).map(s => [s.accountId, { name: s.name }])),
    [table]
  )
}
