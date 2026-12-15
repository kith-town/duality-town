/**
 * Players in a campaign (docs/adr/004-live-table.md): the GM invites players
 * with a link; they sign in, join and bring a character from the Builder, and
 * stay members until the GM removes them. Everyone sees the party, Fear and
 * countdowns as they change, through the campaign's live table (its room).
 *
 * The GM's campaign stays the one they edit (in this browser and their
 * account): `GmSync` sends its name, Fear and countdowns to the room whenever
 * they change, and folds the players' seats into the party. A player's
 * character stays theirs too, in the Builder: the table view marks it with
 * the Builder's own store and sends it to the room after every change.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { type Character, derive, upgrade } from '../builder/character'
import { seatCharacters } from '../builder/party'
import { allCharacters, useCharacters } from '../builder/store'
import { useSyncStatus as useCharacterSync } from '../builder/sync'
import { catchUp } from '../builder/useParty'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { navigate } from '../lib/router'
import { forTable, stamp, usePlayerSeat } from '../table/seat'
import { sendTo, type TableState, useTable } from '../table/socket'
import {
  closeTable,
  inviteLink,
  joinTable,
  newInvite,
  openTable,
  removeSeat,
  type TableInfo,
  useTables,
} from '../table/tables'
import { type Campaign, MAX_FEAR, type PartyMember, uid } from './campaign'
import { tierOf } from './encounter'
import { KithLink, KithPanel } from './KithTable'
import { PartyCard } from './PartyCard'
import { FearTrack, Head } from './parts'
import { Suggestions } from './SeatSheet'
import { href, updateCampaign } from './store'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/** The table the signed-in GM runs for campaign `c`, if they opened one. */
export function useCampaignTable(c: Campaign): TableInfo | null {
  const { tables } = useTables()
  return tables.find((t) => t.role === 'gm' && t.campaignId === c.id) ?? null
}

export { seatCharacters }

/** The seats' characters for campaign `c`'s table, while it is open here. */
export function useSeats(c: Campaign): Map<string, Character> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(() => seatCharacters(table?.seats), [table])
}

/* ---------------------------------------------------------------- GM ---- */

/**
 * Keeps the room in step with the GM's campaign while any campaign screen is
 * open: name, Fear and countdowns go out; seats come in as party members.
 */
export function GmSync({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)

  useEffect(() => {
    if (!info || status !== 'live' || !table || table.you.role !== 'gm') return
    if (table.name !== c.name) sendTo(info.id, { type: 'name', name: c.name })
    if (table.fear !== c.fear) sendTo(info.id, { type: 'fear', fear: c.fear })
    if (JSON.stringify(table.countdowns) !== JSON.stringify(c.countdowns))
      sendTo(info.id, { type: 'countdowns', countdowns: c.countdowns })
    if (JSON.stringify(table.rules) !== JSON.stringify(c.rules))
      sendTo(info.id, { type: 'rules', rules: c.rules })
  }, [info, status, table, c.name, c.fear, c.countdowns, c.rules])

  // The GM's own characters in the party carry the campaign's rules to their sheets.
  const characters = useCharacters()
  useEffect(() => {
    const linked = new Set(c.party.map((m) => m.characterId).filter(Boolean))
    for (const ch of characters) {
      if (linked.has(ch.id)) stamp(ch.id, { id: c.id, table: null, name: c.name, rules: c.rules })
      else if (ch.campaign && ch.campaign.table === null && ch.campaign.id === c.id)
        stamp(ch.id, null)
    }
  }, [characters, c.id, c.name, c.rules, c.party])

  // Seats become party members; a member whose seat is gone stays, by name and level.
  useEffect(() => {
    if (!table || status !== 'live') return
    const chars = seatCharacters(table.seats)
    const seated = new Set(table.seats.map((s) => s.accountId))
    let changed = false
    const party: PartyMember[] = c.party.map((m) => {
      if (!m.seat) return m
      if (!seated.has(m.seat)) {
        changed = true
        const { seat: _, ...rest } = m
        return rest
      }
      const ch = chars.get(m.seat)
      const seat = table.seats.find((s) => s.accountId === m.seat)
      const name = ch?.name || seat?.name || m.name
      const level = ch ? derive(ch).level : m.level
      if (name === m.name && level === m.level) return m
      changed = true
      return { ...m, name, level }
    })
    for (const s of table.seats) {
      if (party.some((m) => m.seat === s.accountId)) continue
      const ch = chars.get(s.accountId)
      party.push({
        id: uid(),
        name: ch?.name || s.name,
        level: ch ? derive(ch).level : 1,
        characterId: null,
        seat: s.accountId,
      })
      changed = true
    }
    if (changed) updateCampaign(c.id, (x) => ({ ...x, party }))
  }, [table, status, c.id, c.party])

  return null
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
            Sign in with Discord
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
            className="btn gold"
            disabled={busy}
            onClick={() => run(() => openTable(c))}
          >
            Invite players
          </button>
        </Button>
        <p className="live-line">
          Get a link to send your players. They join with their own account, bring a character, and
          see the party, Fear and countdowns as you change them.
        </p>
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
            ? `${seats.length} ${seats.length === 1 ? 'player' : 'players'} · ${seats.filter((s) => s.online).length} here now`
            : 'No players have joined yet'
          : status === 'ended'
            ? 'Not connected'
            : 'Connecting…'}
      </p>
      <div className="live-invite">
        <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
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
            {copied ? 'Copied' : 'Copy invite'}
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
      <KithLink key={info.kithCampaignId ?? ''} info={info} />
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
  if (!info || !table || table.seats.length === 0) return null
  const start = () => {
    if (!sendTo(info.id, { type: 'session' })) {
      setSaid('Not connected: try again in a moment.')
      return
    }
    const today = new Date().toISOString().slice(0, 10)
    const last = [...c.sessions].sort((a, b) => b.number - a.number)[0]
    const number = last && last.date === today ? last.number : (last?.number ?? 0) + 1
    if (!last || last.date !== today)
      updateCampaign(c.id, (x) => ({
        ...x,
        sessions: [...x.sessions, { id: uid(), number, date: today, title: '', notes: '' }],
      }))
    setSaid(`Session ${number} started: once-per-session uses come back on every player's sheet.`)
  }
  return (
    <div className="live-actions start-session">
      <Button native>
        <button
          type="button"
          className="btn"
          disabled={status !== 'live'}
          title="Refreshes once-per-session uses on every player's sheet"
          onClick={start}
        >
          Start a new session
        </button>
      </Button>
      {said && (
        <span className="live-line" role="status">
          {said}
        </span>
      )}
    </div>
  )
}

/** The GM removes a player from the table (their character leaves with them). */
export function removeFromTable(c: Campaign, info: TableInfo | null, accountId: string) {
  if (info) void removeSeat(info.id, accountId).catch(() => {})
  updateCampaign(c.id, (x) => ({ ...x, party: x.party.filter((m) => m.seat !== accountId) }))
}

/** The players at campaign `c`'s table, by account: their name and whether they are here now. */
export function usePlayers(c: Campaign): Map<string, { name: string; online: boolean }> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(
    () =>
      new Map((table?.seats ?? []).map((s) => [s.accountId, { name: s.name, online: s.online }])),
    [table],
  )
}

/* ------------------------------------------------------------ Players ---- */

/** The campaigns this account plays in, for the campaigns list: cards like the GM's own. */
export function JoinedTables() {
  const { tables } = useTables()
  const joined = tables.filter((t) => t.role === 'player')
  if (!joined.length) return null
  return (
    <section className="camp-section" aria-label="Campaigns you play in">
      <Head aside={joined.length}>Campaigns you play in</Head>
      <div className="camp-grid masonry">
        {joined.map((t) => (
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
  const party = (table?.seats ?? []).map((s) => chars.get(s.accountId)?.name || s.name)
  const levels = [...chars.values()].map((c) => derive(c).level)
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
                mine ? `Playing ${mine.name || 'an unnamed character'}` : 'No character assigned',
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

/** `/campaigns/join/<invite>/`: sign in, take the seat, go to the table. */
export function JoinView({ invite }: { invite: string }) {
  const session = useSession()
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (session.status !== 'signedIn') return
    let gone = false
    joinTable(invite)
      .then((t) => {
        if (gone) return
        window.location.replace(
          t.role === 'gm' && t.campaignId ? href.campaign(t.campaignId) : href.table(t.id),
        )
      })
      .catch((e) => !gone && setError((e as Error).message))
    return () => {
      gone = true
    }
  }, [session.status, invite])

  return (
    <div className="camp-missing">
      <h1>Join a campaign</h1>
      {session.status === 'signedOut' ? (
        <>
          <p>
            Your GM invited you to their campaign. Sign in to join, then bring a character from the
            Build section.
          </p>
          <Button native variant="primary">
            <button type="button" className="btn gold" onClick={signIn}>
              Sign in with Discord
            </button>
          </Button>
        </>
      ) : error ? (
        <p>
          {error}. Ask your GM for a new link. <a href={href.list}>All campaigns</a>
        </p>
      ) : (
        <p className="muted">Joining…</p>
      )}
    </div>
  )
}

/**
 * `/campaigns/t/<id>/`: a campaign as one of its players sees it. The player assigns one
 * of their own characters to it; the room keeps that assignment, so it holds
 * on every device they sign in on, and every change to the character is sent
 * (`table/seat.ts`).
 */
export function TableView({ id }: { id: string }) {
  const session = useSession()
  // The account's characters, so one made on another device can be assigned here.
  useCharacterSync()
  const { state, characters, assigned, mine } = usePlayerSeat(
    session.status === 'signedIn' ? id : null,
  )
  const live = state.status === 'live'
  const table = state.table
  // The Kith table the GM linked this one to (docs/adr/006-kith-managed-tables.md).
  const kithCampaign = useTables().tables.find((t) => t.id === id)?.kithCampaignId

  // On a Kith-linked table, the assigned character goes on the player's Kith
  // roster seat (`/api/tables/<id>/kith/character/`): best effort, unseen.
  useEffect(() => {
    if (kithCampaign === undefined || !assigned?.id) return
    void fetch(`/api/tables/${id}/kith/character/`, {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ characterId: assigned.id }),
    }).catch(() => undefined)
  }, [id, kithCampaign, assigned?.id, assigned?.name])

  // A session the GM started: the assigned character starts it too, once.
  useEffect(() => {
    if (live && mine && table) catchUp(id, table, mine.id)
  }, [id, live, mine?.id, table?.session])

  const assign = (next: string) => {
    const c = characters.find((x) => x.id === next)
    sendTo(id, { type: 'character', character: c ? forTable(c) : null })
  }

  if (session.status === 'signedOut')
    return (
      <div className="camp-missing">
        <h1>Campaign</h1>
        <p>Sign in to play in this campaign.</p>
        <Button native variant="primary">
          <button type="button" className="btn gold" onClick={signIn}>
            Sign in with Discord
          </button>
        </Button>
      </div>
    )
  if (state.status === 'ended' || state.status === 'refused' || (table && table.you.role === 'gm'))
    return <TableGone state={state} />
  if (!table)
    return (
      <div className="camp-missing">
        <p className="muted">Opening the campaign…</p>
      </div>
    )

  const me = table.you.accountId
  const others = table.seats.filter((s) => s.accountId !== me)
  const chars = seatCharacters(table.seats)
  return (
    <div className="camp live-table">
      <header className="camp-bar">
        <a className="camp-back" href={href.list} aria-label="All campaigns">
          ‹
        </a>
        <div className="camp-bar-name">
          <h1 className="camp-name">{table.name || 'Untitled campaign'}</h1>
          <p className="camp-pitch live-status" role="status">
            <span className={`live-dot ${live ? 'on' : ''}`} aria-hidden="true" />
            GM {table.gm.name}
            {table.gm.online ? '' : ' (away)'}
            {live ? '' : ' · reconnecting…'}
          </p>
        </div>
        <LeaveButton id={id} />
      </header>
      {kithCampaign !== undefined && <KithPanel key={kithCampaign} id={id} />}

      <div className="camp-cols">
        <section className="camp-col" aria-label="Your character">
          <Head>Your character</Head>
          <select
            className="party-link"
            value={assigned?.id ?? ''}
            aria-label="Assign one of your characters to this campaign"
            onChange={(e) => assign(e.target.value)}
          >
            <option value="">
              {characters.length ? 'Assign a character…' : 'No characters yet'}
            </option>
            {assigned && !mine && (
              <option value={assigned.id}>{assigned.name || 'Unnamed'} (on another device)</option>
            )}
            {characters.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || 'Unnamed'}
              </option>
            ))}
          </select>
          {assigned && (
            <Suggestions tableId={id} waiting={table.suggestions} assigned={upgrade(assigned)} />
          )}
          {mine ? (
            <PartyCard c={mine} editable />
          ) : assigned ? (
            <>
              <PartyCard c={upgrade(assigned)} />
              <p className="live-line">
                This character was made on another device. Open the <a href="/build/">Build</a>{' '}
                there once while signed in, and it can be marked here.
              </p>
            </>
          ) : (
            <p className="camp-empty static">
              Assign one of your characters to this campaign: the GM and the party see it, and what
              you mark here is saved to its sheet. Characters come from the{' '}
              <a href="/build/">Build</a>.
            </p>
          )}
        </section>

        <section className="camp-col" aria-label="The table">
          <Head aside={`${table.fear}/12`}>Fear</Head>
          <div className="camp-fear">
            <FearTrack value={table.fear} big />
          </div>
          <Head aside={table.countdowns.length || undefined}>Countdowns</Head>
          {table.countdowns.length ? (
            <div className="countdowns">
              {table.countdowns.map((cd) => (
                <div
                  key={cd.id}
                  className={`countdown k-${cd.kind}${cd.value === 0 ? ' done' : ''}`}
                >
                  <div className="cd-top">
                    <span className="cd-num">{cd.value}</span>
                    <span className="cd-name">
                      <b>{cd.name}</b>
                      <small>
                        {cd.value} of {cd.start} left
                      </small>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="camp-empty static">No countdowns running.</p>
          )}
        </section>

        <section className="camp-col" aria-label="The party">
          <Head aside={others.length || undefined}>The party</Head>
          {others.length === 0 && <p className="camp-empty static">Nobody else has joined yet.</p>}
          {others.map((s) => {
            const ch = chars.get(s.accountId)
            return ch ? (
              <PartyCard
                key={s.accountId}
                c={ch}
                player={s}
                sheet={href.tablePc(id, s.accountId)}
              />
            ) : (
              <div key={s.accountId} className="pc-row">
                <span className={`live-dot ${s.online ? 'on' : ''}`} aria-hidden="true" />
                <span className="pc-name">
                  <b>{s.name}</b>
                  <small>Choosing a character</small>
                </span>
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}

function TableGone({ state }: { state: TableState }) {
  const gm = state.table?.you.role === 'gm'
  return (
    <div className="camp-missing">
      <h1>{gm ? 'This is your campaign' : 'You are not in this campaign'}</h1>
      <p>
        {gm
          ? 'You run it from your campaigns.'
          : state.status === 'refused'
            ? 'Ask your GM for an invite link.'
            : 'The GM removed you, or deleted the campaign.'}{' '}
        <a href={href.list}>All campaigns</a>
      </p>
    </div>
  )
}

function LeaveButton({ id }: { id: string }) {
  const [confirm, setConfirm] = useState(false)
  if (!confirm)
    return (
      <Button native size="sm">
        <button type="button" className="mini" onClick={() => setConfirm(true)}>
          Leave campaign
        </button>
      </Button>
    )
  return (
    <Button native size="sm" variant="danger">
      <button
        type="button"
        className="mini danger"
        onClick={() =>
          void closeTable(id).then(() => {
            // The character no longer plays by this campaign's rules.
            for (const c of allCharacters()) if (c.campaign?.table === id) stamp(c.id, null)
            navigate(href.list)
          })
        }
      >
        Leave for good
      </button>
    </Button>
  )
}
