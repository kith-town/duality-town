import { Campaign as CampaignLayout } from 'kithtown/kith/ui/react/campaign'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useSyncExternalStore } from 'react'
import { type Character, derive, upgrade } from '../builder/character'
import { seatCharacters } from '../builder/party'
import { allCharacters, href as builder } from '../builder/store'
import { useSyncStatus as useCharacterSync } from '../builder/sync'
import { catchUp } from '../builder/useParty'
import { ask } from '../lib/ask'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { hadSection, isFolded } from '../table/kithSection'
import { forTable, stamp, useKithSeat, usePlayerSeat } from '../table/seat'
import { sendTo, type TableState } from '../table/socket'
import { TableStop } from '../table/stop'
import { closeTable, useTables } from '../table/tables'
import { CampaignTop, FearBox, NextCountdown } from './CampaignTop'
import { KithPanel, KithWait } from './KithTable'
import { PartyCard } from './PartyCard'
import { Head, Panel } from './parts'
import { RollFeed } from './RollFeed'
import { PlayerRules } from './RulesView'
import { adopted } from './rulesets'
import { TableSafety } from './Safety'
import { SuggestedNote, Suggestions } from './SeatSuggestions'
import { href, PLAYER_TABS, type PlayerTab } from './store'

/** Out of Hit Points, with no death move made yet: the moves are on the sheet (`builder/LastMarks.tsx`). */
const atLastHitPoint = (c: Character) => {
  const max = derive(c).hp?.value
  return max !== undefined && c.play.hp >= max && !c.play.death
}

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/**
 * `/campaigns/t/<id>/`: a campaign as one of its players sees it. The player assigns one
 * of their own characters to it; the room keeps that assignment, so it holds
 * on every device they sign in on, and every change to the character is sent
 * (`table/seat.ts`).
 */
export function TableView({ id, tab }: { id: string; tab: PlayerTab }) {
  const session = useSession()
  // The account's characters, so one made on another device can be assigned here.
  useCharacterSync()
  const { state, characters, assigned, mine } = usePlayerSeat(
    session.status === 'signedIn' ? id : null
  )
  const live = state.status === 'live'
  const table = state.table
  usePageTitle(table ? table.name.trim() || 'Untitled campaign' : undefined)
  // The Kith table the GM linked this one to (docs/adr/006-kith-managed-tables.md).
  const { loaded, tables } = useTables()
  const kithCampaign = tables.find(t => t.id === id)?.kithCampaignId

  useKithSeat(id, assigned)

  // A session the GM started: the assigned character starts it too, once.
  useEffect(() => {
    if (live && mine && table) catchUp(id, table, mine.id)
  }, [id, live, mine, table?.session])

  const assign = (next: string) => {
    const c = characters.find(x => x.id === next)
    sendTo(id, { type: 'character', character: c ? forTable(c) : null })
  }

  if (session.status === 'signedOut')
    return (
      <div className="camp-missing">
        <h1>Campaign</h1>
        <p>Sign in to play in this campaign.</p>
        <Button native variant="primary">
          <button type="button" className="btn" onClick={signIn}>
            Sign in
          </button>
        </Button>
      </div>
    )
  if (state.status === 'ended' || state.status === 'refused' || (table && table.you.role === 'gm'))
    return <TableGone state={state} />
  if (!table)
    return (
      <>
        {/* Where the open campaign has it, so a question asked meanwhile stays up. */}
        <TableStop ids={[id]} />
        <div className="camp-missing">
          <p className="muted" role="status">
            {session.status === 'loading' && session.failed
              ? SESSION_UNKNOWN
              : 'Opening the campaign…'}
          </p>
        </div>
      </>
    )

  const me = table.you.accountId
  const others = table.seats.filter(s => s.accountId !== me)
  const chars = seatCharacters(table.seats)
  const homebrew = table.rules.homebrew
  // The GM's page as a player has it (st-campaign, `CampaignTop.tsx`): the same bar,
  // row and tabs; Overview is their character, and the rail the table's rolls.
  return (
    <>
      <TableStop ids={[id]} />
      <CampaignLayout className="camp camp-dash live-table" railLabel="The table">
        <header slot="head" className="camp-bar">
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

        <CampaignTop
          tabs={PLAYER_TABS}
          tab={tab}
          to={t => href.tableTab(id, t)}
          counts={{ table: adopted(table.rules).length + homebrew.length }}
        >
          <FearBox value={table.fear} />
          <NextCountdown list={table.countdowns} />
        </CampaignTop>

        {tab === 'overview' && (
          <section className="live-mine" aria-label="Your character">
            {loaded || kithCampaign !== undefined ? (
              // Not on Kith.town too: it says why.
              <KithPanel key={kithCampaign ?? ''} id={id} linked={kithCampaign !== undefined} />
            ) : (
              hadSection(id) && <KithWait folded={isFolded(id)} />
            )}
            <Head>Your character</Head>
            <select
              className="party-link"
              value={assigned?.id ?? ''}
              aria-label="Assign one of your characters to this campaign"
              disabled={!live}
              onChange={e => assign(e.target.value)}
            >
              <option value="">
                {characters.length ? 'Assign a character…' : 'No characters yet'}
              </option>
              {assigned && !mine && (
                <option value={assigned.id}>
                  {assigned.name || 'Unnamed'} (on another device)
                </option>
              )}
              {characters.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name || 'Unnamed'}
                </option>
              ))}
            </select>
            {mine ? (
              <>
                <PartyCard c={mine} editable />
                <div role="status">
                  {atLastHitPoint(mine) && (
                    <p className="live-line">
                      Last Hit Point marked.{' '}
                      <a href={builder.sheet(mine.id)}>Make a death move on your sheet</a>.
                    </p>
                  )}
                </div>
              </>
            ) : assigned ? (
              <>
                <PartyCard c={upgrade(assigned)} />
                <p className="live-line">
                  This character was made on another device. Open <a href="/build/">Build</a> on
                  this device once while signed in, then you can mark it here.
                </p>
              </>
            ) : (
              <div className="camp-empty static">
                <p>
                  Pick who you’re playing: the GM and the party see them, and what you mark here is
                  saved to their sheet.
                </p>
                <Button native variant={characters.length ? 'quiet' : 'primary'}>
                  {/* Its finished sheet offers to play it here (`builder/SeatWaiting.tsx`). */}
                  <a className={characters.length ? 'btn ghost' : 'btn'} href={builder.start(null)}>
                    Make a character for {table.name.trim() || 'this campaign'}
                  </a>
                </Button>
              </div>
            )}
          </section>
        )}
        {/* Under the character, so one arriving never moves the marks being pressed; on every
            tab, so the Undo of one just applied outlasts a change of tab. */}
        {assigned && (
          <div
            id="suggested"
            className={tab === 'overview' && table.suggestions.length ? 'live-mine' : 'toast-only'}
          >
            <Suggestions
              tableId={id}
              waiting={table.suggestions}
              assigned={upgrade(assigned)}
              away={tab !== 'overview'}
            />
          </div>
        )}

        {tab === 'overview' && table.countdowns.length > 1 && (
          <section className="live-mine" aria-label="Countdowns">
            <Panel title="Countdowns" aside={table.countdowns.length}>
              <div className="countdowns">
                {table.countdowns.map(cd => (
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
            </Panel>
          </section>
        )}

        {tab === 'party' && (
          <section className="camp-party" aria-label="The party">
            <Head aside={others.length || undefined}>The party</Head>
            {others.length === 0 && (
              <p className="camp-empty static">Nobody else has joined yet.</p>
            )}
            <div className="party masonry">
              {others.map(s => {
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
            </div>
          </section>
        )}

        {tab === 'table' && (
          <section className="camp-col" aria-label="Rules">
            <Panel title="Rules" aside={adopted(table.rules).length + homebrew.length || undefined}>
              <PlayerRules rules={table.rules} />
            </Panel>
          </section>
        )}

        {tab === 'safety' && <TableSafety key={kithCampaign ?? ''} id={id} />}

        {assigned && (
          <SuggestedNote
            key={tab}
            waiting={table.suggestions.length}
            at="suggested"
            away={tab === 'overview' ? undefined : href.table(id)}
          />
        )}

        <div slot="rail" className="camp-rail">
          <RollFeed table={table} />
        </div>
      </CampaignLayout>
    </>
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
            : 'You left on Kith.town, the GM removed you, or the campaign was deleted or hidden.'}{' '}
        <a href={href.list}>All campaigns</a>
      </p>
    </div>
  )
}

function LeaveButton({ id }: { id: string }) {
  const leave = async () => {
    const sure = await ask({
      heading: 'Leave this campaign?',
      message: 'Your character stays yours. To come back you need an invite from the GM.',
      confirmLabel: 'Leave'
    })
    if (!sure) return
    await closeTable(id)
    // The character no longer plays by this campaign's rules.
    for (const c of allCharacters()) if (c.campaign?.table === id) stamp(c.id, null)
    navigate(href.list)
  }
  return (
    <Button native size="sm">
      <button type="button" className="mini" onClick={() => void leave()}>
        Leave campaign
      </button>
    </Button>
  )
}
