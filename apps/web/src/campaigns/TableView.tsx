import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { callName, UNNAMED } from '../builder/callName'
import { type Character, derive, upgrade } from '../builder/character'
import { Waiting } from '../builder/Halves'
import { Part } from '../builder/Part'
import { PHONE } from '../builder/PhoneTop'
import { seatCharacters } from '../builder/party'
import { allCharacters, href as builder } from '../builder/store'
import { characterSync } from '../builder/sync'
import { catchUp } from '../builder/useParty'
import { askWords } from '../builder/whichToKeep'
import { useWhichToKeep } from '../components/useWhichToKeep'
import { ask } from '../lib/ask'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { keepLast } from '../lib/lastOpened'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useMedia } from '../lib/useMedia'
import { forTable, stamp, usePlayerSeat } from '../table/seat'
import { sendTo, type TableState } from '../table/socket'
import { TableStop } from '../table/stop'
import { closeTable, useTables } from '../table/tables'
import { AfterSession } from './AfterSession'
import { CampaignFrame, TAB_NAMES, WhoIsIn } from './CampaignFrame'
import { TableCountdowns } from './Countdowns'
import { Hearing } from './Hearing'
import { answerWanted, PlayerKith, useKith } from './KithTab'
import { PartyCard } from './PartyCard'
import { NO_CHARACTER, NOT_IN_YET, Told } from './parts'
import { RollFeed } from './RollFeed'
import { PlayerRules } from './RulesView'
import { adopted } from './rulesets'
import { TableSafety } from './Safety'
import { href, PLAYER_TABS, type PlayerTab } from './store'
import { TableWiki } from './Wiki'

/** Out of Hit Points, with no death move made yet: the moves are on the sheet (`builder/LastMarks.tsx`). */
const atLastHitPoint = (c: Character) => {
  const max = derive(c).hp?.value
  return max !== undefined && c.play.hp >= max && !c.play.death
}

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

const LIST = { href: href.list, label: 'All campaigns' }

/**
 * `/campaigns/t/<id>/`: a campaign as one of its players sees it. The player assigns one
 * of their own characters to it; the room keeps that assignment, so it holds
 * on every device they sign in on, and every change to the character is sent
 * (`table/seat.ts`).
 */
export function TableView({ id, tab }: { id: string; tab: PlayerTab }) {
  const session = useSession()
  // The account's characters, so one made on another device can be assigned here.
  characterSync.useSyncStatus()
  useWhichToKeep(characterSync, askWords)
  const { state, characters, assigned, mine } = usePlayerSeat(
    session.status === 'signedIn' ? id : null
  )
  const live = state.status === 'live'
  const phone = useMedia(PHONE)
  const table = state.table
  usePageTitle(
    ...(table
      ? [tab !== 'overview' && TAB_NAMES[tab], table.name.trim() || 'Untitled campaign']
      : [])
  )
  // The Kith table the GM linked this one to (docs/adr/006-kith-managed-tables.md).
  const { loaded, tables } = useTables()
  const { kithCampaignId, waiting: toCome = [] } = tables.find(t => t.id === id) ?? {}
  // One that is not on Kith.town is asked for too: the answer says why.
  const kith = useKith(loaded || kithCampaignId !== undefined ? id : null, table?.name, {
    kithCampaignId
  })

  // What the home page leads back to.
  const playing = table?.you.role === 'player' ? table : null
  const [title, gm] = [playing?.name.trim() || 'Untitled campaign', playing?.gm.name]
  useEffect(() => {
    if (gm !== undefined)
      keepLast('campaign', {
        id,
        name: title,
        line: `Campaign, run by ${gm}`,
        href: href.table(id)
      })
  }, [id, title, gm])

  // A session the GM started: the assigned character starts it too, once.
  useEffect(() => {
    if (live && mine && table) catchUp(id, table, mine.id)
  }, [id, live, mine, table?.session])

  // A character they played in the campaign this one follows, to bring along.
  const { side } = kith
  const follows = side && 'table' in side ? side.follows : undefined
  const before = follows ? characters.filter(c => c.campaign?.table === follows) : []

  const assign = (next: string) => {
    const c = characters.find(x => x.id === next)
    sendTo(id, { type: 'character', character: c ? forTable(c) : null })
  }

  if (session.status === 'signedOut')
    return (
      <Told title="Campaign" back={LIST}>
        <p>Sign in to play in this campaign.</p>
        <Button native>
          <button type="button" className="btn" onClick={signIn}>
            Sign in
          </button>
        </Button>
      </Told>
    )
  if (state.status === 'ended' || state.status === 'refused' || (table && table.you.role === 'gm'))
    return <TableGone state={state} mine={tables.find(t => t.id === id)?.campaignId} />
  if (!table)
    return (
      <>
        {/* Where the open campaign has it, so a question asked meanwhile stays up. */}
        <TableStop ids={[id]} />
        <Waiting
          key="waiting"
          of="tabs"
          why={session.status === 'loading' && session.failed ? SESSION_UNKNOWN : undefined}
        >
          Opening the campaign…
        </Waiting>
      </>
    )

  const me = table.you.accountId
  const others = table.seats.filter(s => s.accountId !== me)
  const chars = seatCharacters(table.seats)
  const name = table.name.trim() || 'Untitled campaign'
  const rules = adopted(table.rules).length + table.rules.homebrew.length
  // The GM's page as a player has it: the same dark half, to read, and the same tabs, of which
  // Overview is their own character beside the table's rolls.
  return (
    <>
      <TableStop ids={[id]} />
      <CampaignFrame
        back={LIST}
        name={
          <>
            <h1>{name}</h1>
            <p role="status">
              GM {table.gm.name}
              {live ? '' : '. Reconnecting…'}
            </p>
          </>
        }
        fear={table.fear}
        countdowns={<TableCountdowns list={table.countdowns} few={phone} />}
        who={
          <WhoIsIn
            members={table.seats.map(s => {
              const ch = chars.get(s.accountId)
              const you = s.accountId === me
              return {
                key: s.accountId,
                name: ch ? callName(ch) : null,
                sheet: !ch
                  ? undefined
                  : !you
                    ? href.tablePc(id, s.accountId)
                    : mine
                      ? builder.sheet(mine.id)
                      : undefined,
                says: you ? `${s.name} (you)` : s.name
              }
            })}
          />
        }
        // Turned off while it is open, the rules' tab says so before it goes.
        tabs={PLAYER_TABS.filter(t => t !== 'rules' || rules > 0 || tab === 'rules')}
        tab={tab}
        to={t => href.tableTab(id, t)}
        counts={{ rules }}
        wants={{ kith: answerWanted(kith) }}
        acts={
          mine &&
          !phone && (
            <a className="go" href={builder.sheet(mine.id)}>
              Open sheet
            </a>
          )
        }
      >
        <div className={tab === 'overview' ? 'pane-body two' : 'pane-body'}>
          {tab === 'overview' && (
            <div className="parts">
              <AfterSession kith={kith} />
              <Part name="Your character">
                <select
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
                      {assigned.name || UNNAMED} (on another device)
                    </option>
                  )}
                  {characters.map(x => (
                    <option key={x.id} value={x.id}>
                      {callName(x)}
                    </option>
                  ))}
                </select>
                {mine ? (
                  <>
                    {phone && (
                      <a className="btn" href={builder.sheet(mine.id)}>
                        Open sheet
                      </a>
                    )}
                    <PartyCard c={mine} own sheet={builder.sheet(mine.id)} />
                    <div role="status">
                      {atLastHitPoint(mine) && (
                        <p className="notice">
                          Last Hit Point marked.{' '}
                          <a href={builder.sheet(mine.id)}>Make a death move on your sheet</a>.
                        </p>
                      )}
                    </div>
                  </>
                ) : assigned ? (
                  <>
                    <PartyCard c={upgrade(assigned)} />
                    <p className="says">
                      This character was made on another device. Open the{' '}
                      <a href="/build/">Builder</a> on this device once while signed in, then you
                      can play from its sheet.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="says">Pick your character. The GM and the party can see them.</p>
                    {before.map(c => (
                      <Button native key={c.id}>
                        <button
                          type="button"
                          className="btn"
                          disabled={!live}
                          onClick={() => assign(c.id)}
                        >
                          Bring {callName(c)} from {c.campaign?.name.trim() || 'the last campaign'}
                        </button>
                      </Button>
                    ))}
                    {/* Its finished sheet offers to play it here (`builder/SeatWaiting.tsx`). */}
                    <a
                      className={characters.length ? 'btn ghost' : 'btn'}
                      href={builder.start(null)}
                    >
                      New character for {table.name.trim() || 'this campaign'}
                    </a>
                  </>
                )}
              </Part>
              {kithCampaignId && <Hearing id={id} />}
            </div>
          )}

          {tab === 'party' && (
            <Part name="The party">
              {others.length + toCome.length === 0 && (
                <p className="says">Nobody else has joined yet.</p>
              )}
              <div className="blocks">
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
                    <article key={s.accountId} className="blk">
                      <h3>{NO_CHARACTER}</h3>
                      <p className="says">{s.name}</p>
                    </article>
                  )
                })}
                {toCome.map(p => (
                  <article key={p.person} className="blk">
                    <h3>{NO_CHARACTER}</h3>
                    <p className="says">{p.name}</p>
                    <p className="says">{NOT_IN_YET}</p>
                  </article>
                ))}
              </div>
              <LeaveButton id={id} name={name} />
            </Part>
          )}

          {tab === 'rules' && <PlayerRules rules={table.rules} />}

          {tab === 'wiki' && (
            <TableWiki key={kithCampaignId ?? ''} id={id} tab={href.tableTab(id, 'wiki')} />
          )}

          {tab === 'safety' && <TableSafety key={kithCampaignId ?? ''} id={id} />}

          {tab === 'kith' && <PlayerKith id={id} kith={kith} />}

          <div className={tab === 'overview' ? 'parts' : 'no-box'}>
            {tab === 'overview' && <RollFeed table={table} />}
          </div>
        </div>
      </CampaignFrame>
    </>
  )
}

/** `mine`: the reader's own campaign this is the players' address of. */
function TableGone({ state, mine }: { state: TableState; mine: string | undefined }) {
  const gm = state.table?.you.role === 'gm'
  const own = gm ? mine : undefined
  return (
    <Told title={gm ? 'This is your campaign' : 'You are not in this campaign'} back={LIST}>
      <p>
        {gm
          ? 'Players see this address. You run it from your own page.'
          : state.status === 'refused'
            ? 'Ask your GM for an invite link.'
            : 'You left on Kith.town, the GM removed you, or the campaign was deleted or hidden.'}
      </p>
      <a className="btn" href={own ? href.campaign(own) : href.list}>
        {own ? `Open ${state.table?.name.trim() || 'your campaign'}` : 'All campaigns'}
      </a>
    </Told>
  )
}

function LeaveButton({ id, name }: { id: string; name: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const leave = async () => {
    setFailed(null)
    const sure = await ask({
      heading: `Leave ${name}?`,
      message: 'You keep your character. You need a new invite to come back.',
      confirmLabel: 'Leave campaign'
    })
    if (!sure) return
    try {
      await closeTable(id)
    } catch (e) {
      return setFailed((e as Error).message)
    }
    // The character no longer plays by this campaign's rules.
    for (const c of allCharacters()) if (c.campaign?.table === id) stamp(c.id, null)
    navigate(href.list)
  }
  return (
    <>
      <button type="button" className="lnk" onClick={() => void leave()}>
        Leave campaign
      </button>
      {failed && (
        <p className="live-error" role="alert">
          {failed}
        </p>
      )}
    </>
  )
}
