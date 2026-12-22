/**
 * Players in a campaign (docs/adr/004-live-table.md): the GM invites players
 * with a link; they sign in, join and bring a character from the Builder, and
 * stay members until the GM removes them. Everyone sees the party, Fear and
 * countdowns as they change, through the campaign's live table (its room).
 *
 * The GM's campaign stays the one they edit (in this browser and their
 * account): `GmSync` keeps its name, Fear, countdowns and rules and the room's
 * the same (`roomSync.ts`), and folds the players' seats into the party. A player's
 * character stays theirs too, in the Builder: the table view marks it with
 * the Builder's own store and sends it to the room after every change.
 */

import { ManagedBy } from 'kithtown/kith/ui/react/managed-by'
import { Button } from 'kithtown/ui/react/button'
import { inActivityFrame } from 'kithtown/worker/activity/browser'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { type Character, derive } from '../builder/character'
import { seatCharacters } from '../builder/party'
import { useCharacters } from '../builder/store'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSignedOutHere, useWaited } from '../lib/settling'
import { hadSection, isFolded } from '../table/kithSection'
import type { ClientMessage } from '../table/protocol'
import { stamp } from '../table/seat'
import { sendTo, useTable } from '../table/socket'
import { StopNotice, StopSign } from '../table/stop'
import {
  type Invited,
  inviteLink,
  joinTable,
  newInvite,
  openTable,
  readInvite,
  removeSeat,
  type TableInfo,
  useTables
} from '../table/tables'
import { type Campaign, MAX_FEAR, uid } from './campaign'
import { tierOf } from './encounter'
import { InviteHint } from './InviteHint'
import { KithLink, KithWait } from './KithTable'
import { FearTrack, Head } from './parts'
import { follow, readAgreed, type Sent, seatedParty, step, writeAgreed } from './roomSync'
import { href, updateCampaign } from './store'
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
    if (sync === 'saved' || sync === 'tooLarge') setCurrent(true)
  }, [sync])

  // What this device sent and the room has not answered yet; a dropped connection may have lost it.
  const sent = useRef<Sent>({})
  useEffect(() => () => follow(c.id, false), [c.id])
  // Fear read from the account that the room did not have, after its moment to hear of it.
  const [waited, setWaited] = useState<number | null>(null)
  useEffect(() => {
    if (status !== 'live') {
      sent.current = {}
      follow(c.id, false)
    }
    if (!info || status !== 'live' || !table || table.you.role !== 'gm') return
    const mine = { name: c.name, fear: c.fear, countdowns: c.countdowns, rules: c.rules }
    const next = step(mine, table, readAgreed(c.id, info.id), sent.current, current)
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
    if (Object.keys(next.adopt).length) updateCampaign(c.id, x => ({ ...x, ...next.adopt }))
    return () => clearTimeout(moment)
  }, [info, status, table, current, waited, c.id, c.name, c.fear, c.countdowns, c.rules])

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
    if (party) updateCampaign(c.id, x => ({ ...x, party }))
  }, [table, status, c.id, c.party])

  // The one part of it seen: the stop sign, over whichever campaign screen is open.
  return info ? <StopNotice id={info.id} /> : null
}

/**
 * The party's invite: the GM makes one link for the campaign and shares it.
 * Players who join stay members until the GM removes them or deletes the
 * campaign; the link can be replaced without removing anyone.
 */
export function InvitePlayers({ c }: { c: Campaign }) {
  const session = useSession()
  const { loaded } = useTables()
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await f()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (session.status === 'loading') return null
  if (session.status === 'signedOut')
    return (
      <p className="live-line">
        <Button native>
          <button type="button" className="linkish" onClick={signIn}>
            Sign in
          </button>
        </Button>{' '}
        to invite players: they join from their own accounts and bring their characters.
      </p>
    )
  if (!loaded) return null

  if (!info)
    return (
      <div className="live">
        <Button native variant="primary">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run(() => openTable(c))}
          >
            Invite players
          </button>
        </Button>
        <InviteHint />
        {error && <p className="live-error">{error}</p>}
      </div>
    )

  const link = info.invite ? inviteLink(info.invite) : ''
  const seats = table?.seats ?? []
  return (
    <div className="live">
      <p className="live-status" role="status">
        <span className={`live-dot ${status === 'live' ? 'on' : ''}`} aria-hidden="true" />
        {status === 'live'
          ? seats.length
            ? `${seats.length} ${seats.length === 1 ? 'player' : 'players'} · ${seats.filter(s => s.online).length} online`
            : 'No players have joined yet'
          : status === 'ended'
            ? 'Not connected'
            : 'Connecting…'}
      </p>
      <div className="live-invite">
        <input readOnly value={link} aria-label="Invite link" onFocus={e => e.target.select()} />
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            onClick={() =>
              void navigator.clipboard?.writeText(link).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              })
            }
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </Button>
      </div>
      <div className="live-actions">
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            disabled={busy}
            title="The old link stops working; players who joined stay"
            onClick={() => run(() => newInvite(info.id))}
          >
            New link
          </button>
        </Button>
        {status === 'ended' && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => run(() => openTable(c))}
            >
              Reconnect
            </button>
          </Button>
        )}
      </div>
      {error && <p className="live-error">{error}</p>}
    </div>
  )
}

/** The stop sign for campaign `c`'s table, once the GM has opened it to players. */
export function CampaignStopSign({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const awaited = useTableAwaited(c)
  if (info) return <StopSign key={info.id} id={info.id} />
  return awaited ? (
    <Button native size="sm" variant="danger">
      <button type="button" className="mini danger stop-sign held-place" disabled>
        Stop sign
      </button>
    </Button>
  ) : null
}

/** Whether players have joined campaign `c`: a copy brought in from a file names them with no table of theirs. */
export function useJoined(c: Campaign): boolean {
  const { loaded, error } = useTables()
  const info = useCampaignTable(c)
  // A list that could not be read says nothing of whether they left.
  return c.party.some(m => m.seat) && (info !== null || !loaded || error !== null)
}

/**
 * Whether campaign `c`'s live table, seen here before, is still being read: the
 * bar keeps the places of its buttons, so none arrives later and pushes the page down.
 */
function useTableAwaited(c: Campaign): boolean {
  const { loaded } = useTables()
  const signedOut = useSignedOutHere()
  return !loaded && !signedOut && (hadSection(c.id) !== undefined || c.party.some(m => m.seat))
}

/**
 * Campaign `c`'s Kith.town section, which leads its home (the Overview tab) on
 * every Kith.town site: the kit's Kith card once its live table is on
 * Kith.town (`KithLink`, with the GM's hide control), and before the GM has
 * opened a table, or signed out, a line saying the campaign is powered by
 * Kith.town.
 */
export function CampaignKith({ c }: { c: Campaign }) {
  const { loaded } = useTables()
  const info = useCampaignTable(c)
  const { status } = useSession()
  const signedOut = useSignedOutHere()
  const waited = useWaited()
  // While unknown its place is held, as tall as it was here last, so nothing flashes or jumps.
  const unknown = !signedOut && !loaded
  const away = waited && status === 'loading'
  const had = hadSection(c.id)
  if (unknown && !away && had !== undefined)
    return <KithWait gm hidden={!had} folded={isFolded(c.id)} />
  return (
    <div className={`camp-kith${unknown && !away ? ' is-waiting' : ''}`}>
      {info ? (
        <KithLink key={info.kithCampaignId ?? ''} info={info} />
      ) : (
        <ManagedBy target="_blank">Powered by Kith.town</ManagedBy>
      )}
    </div>
  )
}

/**
 * The GM starts a new session for the whole table: every player's sheet gets
 * its once-per-session uses back (and a Hope per Luckbringer), applied by the
 * player's own browser (`builder/sessions.ts`). Today's session goes in the
 * log unless one is logged already.
 */
export function StartSession({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const [said, setSaid] = useState<string | null>(null)
  // Said over the page, under the bar, so nothing below it moves; then it goes.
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
  const start = () => {
    if (!info || !sendTo(info.id, { type: 'session' })) {
      setSaid('Not connected: try again in a moment.')
      return
    }
    const today = new Date().toISOString().slice(0, 10)
    const last = [...c.sessions].sort((a, b) => b.number - a.number)[0]
    const number = last && last.date === today ? last.number : (last?.number ?? 0) + 1
    if (!last || last.date !== today)
      updateCampaign(c.id, x => ({
        ...x,
        sessions: [...x.sessions, { id: uid(), number, date: today, title: '', notes: '' }]
      }))
    setSaid(`Session ${number} started: once-per-session uses come back on every player’s sheet.`)
  }
  return (
    <div className="start-session">
      <Button native variant="primary">
        <button
          type="button"
          className={`btn gold${table ? '' : ' held-place'}`}
          disabled={status !== 'live'}
          title="Refreshes once-per-session uses on every player’s sheet"
          onClick={start}
        >
          Start session
        </button>
      </Button>
      <span className="start-said" role="status">
        {said}
      </span>
    </div>
  )
}

/** The seats this device's GM is removing: their characters leave with them. */
const removing = new Set<string>()
const seatKey = (table: string, account: string) => `${table}:${account}`

/** The GM removes a player from the table (their character leaves with them). Rejects when it did not happen. */
export async function removeFromTable(
  c: Campaign,
  info: TableInfo | null,
  accountId: string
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
  updateCampaign(c.id, x => ({ ...x, party: x.party.filter(m => m.seat !== accountId) }))
}

/** The players at campaign `c`'s table, by account: their name and whether they are here now. */
export function usePlayers(c: Campaign): Map<string, { name: string; online: boolean }> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(
    () => new Map((table?.seats ?? []).map(s => [s.accountId, { name: s.name, online: s.online }])),
    [table]
  )
}

/* ------------------------------------------------------------ Players ---- */

/** The campaigns this account plays in, for the campaigns list: cards like the GM's own. */
export function JoinedTables() {
  const { tables } = useTables()
  const joined = tables.filter(t => t.role === 'player')
  if (!joined.length) return null
  return (
    <section className="camp-section" aria-label="Campaigns you play in">
      <Head aside={joined.length}>Campaigns you play in</Head>
      <div className="camp-grid masonry">
        {joined.map(t => (
          <JoinedCard key={t.id} t={t} />
        ))}
      </div>
    </section>
  )
}

/**
 * A campaign this account plays in, drawn as the GM's campaign cards are: the
 * party's tier, the name and the party, then Fear. It reads the table live,
 * so Fear and the party are as the GM has them now.
 */
function JoinedCard({ t }: { t: TableInfo }) {
  const { status, table } = useTable(t.id)
  const gone = status === 'ended' || status === 'refused'
  const me = table?.you.accountId
  const chars = seatCharacters(table?.seats)
  const party = (table?.seats ?? []).map(s => chars.get(s.accountId)?.name || s.name)
  const levels = [...chars.values()].map(c => derive(c).level)
  const level = levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1
  const mine = me ? chars.get(me) : undefined
  const name = table?.name || t.name || 'Untitled campaign'
  return (
    <article className="camp-card">
      <a className="camp-card-head" href={href.table(t.id)}>
        <span className="pcard-banner">
          <small>Tier</small>
          {tierOf(level)}
        </span>
        <span className="camp-card-title">
          <b>{name}</b>
          <small>{party.length ? party.join(', ') : 'No party yet'}</small>
        </span>
      </a>
      <div className="camp-card-body">
        {table && (
          <div className="camp-card-fear">
            <span>
              Fear <b>{table.fear}</b>/{MAX_FEAR}
            </span>
            <FearTrack value={table.fear} />
          </div>
        )}
        <p className="camp-card-line">
          {gone
            ? 'You are no longer in this campaign.'
            : [
                `GM ${table?.gm.name || t.gmName}`,
                mine ? `Playing ${mine.name || 'an unnamed character'}` : 'No character assigned'
              ].join(' · ')}
        </p>
      </div>
      <footer className="camp-card-foot">
        <a className="mini" href={href.table(t.id)}>
          Open
        </a>
      </footer>
    </article>
  )
}

/**
 * `/campaigns/join/<invite>/`: which campaign it is and who runs it, then the press that takes the
 * seat. Somebody in it already goes straight to it.
 */
export function JoinView({ invite }: { invite: string }) {
  const session = useSession()
  const [asked, setAsked] = useState<Invited | null>(null)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Read again as the session changes: only then is it known who is in already.
  useEffect(() => {
    if (session.status === 'loading') return
    let gone = false
    // What was read for another session, or another invite, no longer stands.
    setAsked(null)
    setError(null)
    readInvite(invite)
      .then(i => !gone && setAsked(i))
      .catch(e => !gone && setError((e as Error).message))
    return () => {
      gone = true
    }
  }, [session.status, invite])

  // Left before the answer: it must not pull them back here.
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const join = async () => {
    setJoining(true)
    setError(null)
    try {
      const t = await joinTable(invite)
      if (!here.current) return
      const to = t.role === 'gm' && t.campaignId ? href.campaign(t.campaignId) : href.table(t.id)
      // In the Discord Activity a page load would end it: the app moves instead.
      if (inActivityFrame(window.location.hostname)) navigate(to, true)
      else window.location.replace(to)
    } catch (e) {
      if (!here.current) return
      setError((e as Error).message)
      setJoining(false)
    }
  }
  const back = session.status === 'signedIn' && asked?.joined === true
  // Once, when it is known they are in.
  useEffect(() => {
    if (back) void join()
  }, [back])

  const name = asked && (asked.name.trim() || 'Untitled campaign')
  usePageTitle(name ? `Join ${name}` : undefined)
  return (
    <div className="camp-missing">
      <h1>{name ? `Join ${name}` : 'Join a campaign'}</h1>
      {session.status === 'loading' && session.failed ? (
        <p role="status">{SESSION_UNKNOWN}</p>
      ) : error ? (
        <p>
          {error}. Ask your GM for a new link. <a href={href.list}>All campaigns</a>
        </p>
      ) : !asked || joining || back ? (
        <p className="muted">{asked ? 'Joining…' : 'Reading the invite…'}</p>
      ) : (
        <>
          <p>
            {asked.gmName || 'Your GM'} invited you to play. Join, then bring a character from the
            Build section.
          </p>
          <Button native variant="primary">
            {session.status === 'signedIn' ? (
              <button type="button" className="btn" onClick={() => void join()}>
                Join campaign
              </button>
            ) : (
              <button type="button" className="btn" onClick={signIn}>
                Sign in to join
              </button>
            )}
          </Button>
        </>
      )}
    </div>
  )
}
