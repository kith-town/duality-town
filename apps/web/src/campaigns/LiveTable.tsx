/**
 * The live table (docs/adr/004-live-table.md): the GM opens a campaign's table
 * and shares an invite link; players sign in, join and bring a character from
 * the Builder. Everyone sees the party, Fear and countdowns as they change.
 *
 * The GM's campaign stays the one they edit (in this browser and their
 * account): `GmSync` sends its name, Fear and countdowns to the room whenever
 * they change, and folds the players' seats into the party. A player's
 * character stays theirs too, in the Builder: the table view marks it with
 * the Builder's own store and sends it to the room after every change.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { type Character, derive, MAX_HOPE, upgrade } from '../builder/character'
import { Track } from '../builder/marks'
import { updateCharacter, useCharacters } from '../builder/store'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import type { Seat } from '../table/protocol'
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
import { type Campaign, type PartyMember, uid } from './campaign'
import { FearTrack, Head } from './parts'
import { href, updateCampaign } from './store'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/** The table the signed-in GM runs for campaign `c`, if they opened one. */
export function useCampaignTable(c: Campaign): TableInfo | null {
  const { tables } = useTables()
  return tables.find((t) => t.role === 'gm' && t.campaignId === c.id) ?? null
}

/** The characters the players brought, by account, read as the Builder reads its own. */
export function seatCharacters(seats: Seat[] | undefined): Map<string, Character> {
  const map = new Map<string, Character>()
  for (const s of seats ?? []) {
    if (!s.character) continue
    try {
      const c = upgrade(s.character as Character)
      derive(c)
      map.set(s.accountId, c)
    } catch {
      // A body this version cannot read: the player shows by name only.
    }
  }
  return map
}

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
  }, [info, status, table, c.name, c.fear, c.countdowns])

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

/** The dashboard's panel: open the table, share the invite, see who is here, close it. */
export function LiveTablePanel({ c }: { c: Campaign }) {
  const session = useSession()
  const { loaded } = useTables()
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(false)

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
      <div className="live">
        <p className="live-line">
          Players join from their own devices and accounts.{' '}
          <button type="button" className="linkish" onClick={signIn}>
            Sign in with Discord
          </button>{' '}
          to open a live table.
        </p>
      </div>
    )
  if (!loaded) return null

  if (!info)
    return (
      <div className="live">
        <p className="live-line">
          Invite your players: they bring their characters, and everyone sees the party, Fear and
          countdowns as they change.
        </p>
        <button
          type="button"
          className="btn gold"
          disabled={busy}
          onClick={() => run(() => openTable(c))}
        >
          Open a live table
        </button>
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
            ? `Live · ${seats.filter((s) => s.online).length} of ${seats.length} here`
            : 'Live · nobody has joined yet'
          : status === 'ended'
            ? 'Closed'
            : 'Connecting…'}
      </p>
      <div className="live-invite">
        <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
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
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="live-actions">
        <button
          type="button"
          className="mini"
          disabled={busy}
          title="The old link stops working; players already at the table stay"
          onClick={() => run(() => newInvite(info.id))}
        >
          New link
        </button>
        {status === 'ended' && (
          <button
            type="button"
            className="mini"
            disabled={busy}
            onClick={() => run(() => openTable(c))}
          >
            Reopen
          </button>
        )}
        {confirm ? (
          <button
            type="button"
            className="mini danger"
            disabled={busy}
            onClick={() => run(() => closeTable(info.id)).then(() => setConfirm(false))}
          >
            Close for everyone
          </button>
        ) : (
          <button type="button" className="mini" onClick={() => setConfirm(true)}>
            Close table
          </button>
        )}
      </div>
      {error && <p className="live-error">{error}</p>}
    </div>
  )
}

/** The GM removes a player from the table (their character leaves with them). */
export function removeFromTable(c: Campaign, info: TableInfo | null, accountId: string) {
  if (info) void removeSeat(info.id, accountId).catch(() => {})
  updateCampaign(c.id, (x) => ({ ...x, party: x.party.filter((m) => m.seat !== accountId) }))
}

/** Whether a party member's player has the table open now. */
export function useOnline(c: Campaign): Set<string> {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  return useMemo(
    () => new Set((table?.seats ?? []).filter((s) => s.online).map((s) => s.accountId)),
    [table],
  )
}

/* ------------------------------------------------------------ Players ---- */

/** The tables this account sits at, for the campaigns list. */
export function JoinedTables() {
  const { tables } = useTables()
  const joined = tables.filter((t) => t.role === 'player')
  if (!joined.length) return null
  return (
    <section className="live-joined" aria-label="Tables you have joined">
      <Head aside={joined.length}>Tables you have joined</Head>
      <ul>
        {joined.map((t) => (
          <li key={t.id}>
            <a href={href.table(t.id)}>
              <b>{t.name || 'Untitled campaign'}</b>
              <small>GM: {t.gmName}</small>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** `#/join/<invite>`: sign in, take the seat, go to the table. */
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
      <h1>Join a table</h1>
      {session.status === 'signedOut' ? (
        <>
          <p>
            Your GM invited you to their campaign's live table. Sign in to take your seat and bring
            a character from the Builder.
          </p>
          <button type="button" className="btn gold" onClick={signIn}>
            Sign in with Discord
          </button>
        </>
      ) : error ? (
        <p>
          {error}. Ask your GM for a new link. <a href={href.list}>All campaigns</a>
        </p>
      ) : (
        <p className="muted">Taking your seat…</p>
      )}
    </div>
  )
}

const CHOICE_KEY = (table: string) => `duality.table.${table}.character`

/** What leaves the browser: the character as the Builder saves it, the player's notes left out. */
const forTable = (c: Character) => ({ ...c, play: { ...c.play, notes: '' } })

/** `#/t/<id>`: the table as a player sees it. */
export function TableView({ id }: { id: string }) {
  const session = useSession()
  const state = useTable(session.status === 'signedIn' ? id : null)
  const characters = useCharacters()
  const [choice, setChoice] = useState<string | null>(() => localStorage.getItem(CHOICE_KEY(id)))
  const mine = characters.find((c) => c.id === choice) ?? null
  const live = state.status === 'live'

  // Bring the chosen character, and send it again after every change.
  useEffect(() => {
    if (!live) return
    const t = setTimeout(
      () => sendTo(id, { type: 'character', character: mine ? forTable(mine) : null }),
      250,
    )
    return () => clearTimeout(t)
  }, [id, live, mine])

  const pick = (next: string) => {
    setChoice(next || null)
    if (next) localStorage.setItem(CHOICE_KEY(id), next)
    else localStorage.removeItem(CHOICE_KEY(id))
  }

  if (session.status === 'signedOut')
    return (
      <div className="camp-missing">
        <h1>Live table</h1>
        <p>A live table needs you signed in.</p>
        <button type="button" className="btn gold" onClick={signIn}>
          Sign in with Discord
        </button>
      </div>
    )
  const table = state.table
  if (state.status === 'ended' || state.status === 'refused' || (table && table.you.role === 'gm'))
    return <TableGone state={state} />
  if (!table)
    return (
      <div className="camp-missing">
        <p className="muted">Joining the table…</p>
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

      <div className="camp-cols">
        <section className="camp-col" aria-label="Your character">
          <Head>Your character</Head>
          <select
            className="party-link"
            value={mine?.id ?? ''}
            aria-label="Bring a character from the Builder"
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">
              {characters.length ? 'Bring a character…' : 'No characters yet'}
            </option>
            {characters.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || 'Unnamed'}
              </option>
            ))}
          </select>
          {mine ? (
            <PcCard c={mine} editable />
          ) : (
            <p className="camp-empty static">
              Pick a character to bring. Characters come from the <a href="/build/">Builder</a>;
              signed in, the ones you made on other devices are here too.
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
          {others.length === 0 && <p className="camp-empty static">Nobody else is here yet.</p>}
          {others.map((s) => {
            const ch = chars.get(s.accountId)
            return ch ? (
              <PcCard key={s.accountId} c={ch} player={s} />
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
      <h1>{gm ? 'This is your table' : 'This table is closed'}</h1>
      <p>
        {gm
          ? 'You run this table from its campaign.'
          : state.status === 'refused'
            ? 'You are not seated at this table. Ask your GM for an invite link.'
            : 'The GM closed it, or you are no longer seated at it.'}{' '}
        <a href={href.list}>All campaigns</a>
      </p>
    </div>
  )
}

function LeaveButton({ id }: { id: string }) {
  const [confirm, setConfirm] = useState(false)
  if (!confirm)
    return (
      <button type="button" className="mini" onClick={() => setConfirm(true)}>
        Leave table
      </button>
    )
  return (
    <button
      type="button"
      className="mini danger"
      onClick={() =>
        void closeTable(id).then(() => {
          window.location.hash = href.list
        })
      }
    >
      Leave for good
    </button>
  )
}

/** A character at the table: who they are, and the tracks the table watches. */
function PcCard({ c, editable, player }: { c: Character; editable?: boolean; player?: Seat }) {
  const d = derive(c)
  const mark = (key: 'hp' | 'stress' | 'hope' | 'armor') =>
    editable
      ? (n: number) => updateCharacter(c.id, (x) => ({ ...x, play: { ...x.play, [key]: n } }))
      : undefined
  return (
    <article className="live-pc">
      <header className="live-pc-head">
        {player && <span className={`live-dot ${player.online ? 'on' : ''}`} aria-hidden="true" />}
        <span className="pc-level" title={`Level ${d.level}`}>
          {d.level}
        </span>
        <span className="pc-name">
          <b>{c.name || 'Unnamed'}</b>
          <small>
            {[d.subclass?.name, d.cls?.name].filter(Boolean).join(' ')}
            {player ? ` · ${player.name}` : ''}
          </small>
        </span>
        {d.evasion && (
          <span className="pc-stat" title="Evasion">
            <b>{d.evasion.value}</b>
            <small>Eva</small>
          </span>
        )}
        <span className="pc-stat" title="Damage thresholds: Major / Severe">
          <b>
            {d.major.value}/{d.severe.value}
          </b>
          <small>Thr</small>
        </span>
      </header>
      <dl className="live-pc-tracks">
        {d.hp && (
          <div>
            <dt>HP</dt>
            <dd>
              <Track
                kind="hp"
                label="Hit Points"
                value={c.play.hp}
                max={d.hp.value}
                onChange={mark('hp')}
              />
            </dd>
          </div>
        )}
        <div>
          <dt>Stress</dt>
          <dd>
            <Track
              kind="stress"
              label="Stress"
              value={c.play.stress}
              max={d.stress.value}
              onChange={mark('stress')}
            />
          </dd>
        </div>
        <div>
          <dt>Hope</dt>
          <dd>
            <Track
              kind="hope"
              label="Hope"
              value={c.play.hope}
              max={MAX_HOPE}
              onChange={mark('hope')}
            />
          </dd>
        </div>
        {d.armorScore.value > 0 && (
          <div>
            <dt>Armor</dt>
            <dd>
              <Track
                kind="armor"
                label="Armor Slots"
                value={c.play.armor}
                max={d.armorScore.value}
                onChange={mark('armor')}
              />
            </dd>
          </div>
        )}
      </dl>
      {c.play.conditions.length > 0 && (
        <p className="live-pc-conditions">{c.play.conditions.join(' · ')}</p>
      )}
      {editable && (
        <a className="mini" href={`/build/#/c/${c.id}`}>
          Open the full sheet
        </a>
      )}
    </article>
  )
}
