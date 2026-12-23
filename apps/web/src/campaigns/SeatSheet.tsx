/**
 * A player's full sheet inside a campaign (docs/adr/004-live-table.md):
 * everyone in the campaign can read every character the players brought, as
 * the room has it (notes are never sent), but only its owner changes it, in
 * the Builder. The GM can suggest a change; the owner applies it to their own
 * sheet or turns it down (`Suggestions`).
 */

import { Button } from 'kithtown/ui/react/button'
import { useState, useSyncExternalStore } from 'react'
import { type Character, CONDITIONS, derive } from '../builder/character'
import { Waiting } from '../builder/Halves'
import { Track } from '../builder/marks'
import { ProjectBoxes } from '../builder/ProjectsCard'
import { partyOf } from '../builder/party'
import { leftText, MAX_START } from '../builder/projects'
import Sheet from '../builder/Sheet'
import type { SheetPage } from '../builder/store'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import {
  type Answer,
  type ProjectChange,
  SUGGESTED_MARKS,
  type Suggestion,
  type TableSnapshot
} from '../table/protocol'
import { sendTo, useTable } from '../table/socket'
import { TableStop } from '../table/stop'
import type { Campaign, Encounter } from './campaign'
import { GmSync, seatCharacters, useCampaignTable } from './LiveTable'
import { Told } from './parts'
import { Suggestions, SuggestionText } from './SeatSuggestions'
import { href } from './store'
import { type Draft, draftOf, MARK_LABEL, partsOf, resize } from './suggestions'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

const FIGHT = 'fight'
/** A player's sheet as opened from a fight: its way back is that fight. */
export const fromFight = (path: string, encounter: string) => `${path}?${FIGHT}=${encounter}`

/** `/campaigns/g/<id>/pc/<account>/`: a player's sheet, opened from the GM's party. */
export function GmSeatSheet({
  c,
  account,
  page
}: {
  c: Campaign
  account: string
  page: SheetPage
}) {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  // Opened from a fight: back to it, on each of the sheet's pages.
  const fight = c.encounters.find(
    e => e.id === new URLSearchParams(window.location.search).get(FIGHT)
  )
  const back = fight ? href.run(c.id, fight.id) : href.campaignTab(c.id, 'party')
  return (
    <>
      <GmSync c={c} />
      {info && table ? (
        <SeatSheet
          tableId={info.id}
          table={table}
          account={account}
          back={back}
          pc={a => href.pc(c.id, a)}
          page={page}
          fight={fight}
          home={href.campaignTab(c.id, 'party')}
        />
      ) : info ? (
        <Opening />
      ) : (
        <Told title="No players yet" back={{ href: back, label: c.name || 'Untitled campaign' }}>
          <p>Nobody has joined this campaign, so there is no sheet to show.</p>
        </Told>
      )}
    </>
  )
}

/** `/campaigns/t/<table>/pc/<account>/`: a fellow player's sheet, opened from the party. */
export function TableSeatSheet({
  table: id,
  account,
  page
}: {
  table: string
  account: string
  page: SheetPage
}) {
  const session = useSession()
  const { status, table } = useTable(session.status === 'signedIn' ? id : null)
  usePageTitle(table ? table.name.trim() || 'Untitled campaign' : undefined)
  const back = href.tableTab(id, 'party')
  if (session.status === 'signedOut')
    return (
      <Told title="Campaign" back={{ href: href.list, label: 'All campaigns' }}>
        <p>Sign in to see the party’s sheets.</p>
        <Button native>
          <button type="button" className="btn" onClick={signIn}>
            Sign in
          </button>
        </Button>
      </Told>
    )
  if (status === 'ended' || status === 'refused')
    return (
      <Told title="You are not in this campaign" back={{ href: href.list, label: 'All campaigns' }}>
        <p>Only the people in a campaign can see its sheets.</p>
      </Told>
    )
  return (
    <>
      <TableStop ids={[id]} />
      {table ? (
        <SeatSheet
          tableId={id}
          table={table}
          account={account}
          back={back}
          pc={a => href.tablePc(id, a)}
          page={page}
        />
      ) : (
        <Opening
          text={session.status === 'loading' && session.failed ? SESSION_UNKNOWN : undefined}
        />
      )}
    </>
  )
}

const Opening = ({ text = 'Opening the campaign…' }: { text?: string | undefined }) => (
  <div data-waiting-page="">
    <Waiting>{text}</Waiting>
  </div>
)

function SeatSheet({
  tableId,
  table,
  account,
  back,
  pc,
  page,
  fight,
  home = back
}: {
  tableId: string
  table: TableSnapshot
  account: string
  back: string
  /** A party member's sheet in this campaign. */
  pc: (account: string) => string
  /** Which of the sheet's pages the address shows. */
  page: SheetPage
  /** The fight it was opened from, which its way back goes to. */
  fight?: Encounter | undefined
  /** The campaign's own page, where the party's heading links. */
  home?: string
}) {
  const seat = table.seats.find(s => s.accountId === account)
  const c = seat ? (seatCharacters([seat]).get(account) ?? null) : null
  const gm = table.you.role === 'gm'
  const own = table.you.accountId === account
  const campaign = fight ? fight.name || 'the encounter' : table.name || 'Untitled campaign'
  const waiting = table.suggestions.filter(s => s.to === account)
  const way = { href: back, label: campaign }
  if (!seat)
    return (
      <Told title="No longer here" back={way}>
        <p>This player has left the campaign.</p>
      </Told>
    )
  if (!c)
    return (
      <Told title={seat.name} back={way}>
        <p>They have not chosen a character yet.</p>
      </Told>
    )
  const within = (path: string) => (fight ? fromFight(path, fight.id) : path)
  return (
    <div className="camp seat-sheet">
      <Sheet
        key={c.id}
        c={c}
        readOnly
        party={partyOf(table, account, { campaign: home, sheet: a => within(pc(a)) })}
        page={page}
        at={p => within(`${pc(account)}${p === 'sheet' ? '' : `${p}/`}`)}
        table={{
          back: way,
          line: (
            <>
              <span className={`live-dot ${seat.online ? 'on' : ''}`} aria-hidden="true" />
              Played by {seat.name}
              {seat.online ? '' : ' (away)'}
            </>
          ),
          actions: own && (
            <a className="act" href={`/build/c/${c.id}/`}>
              Edit
            </a>
          )
        }}
        lead={
          gm && !own ? (
            <Suggest
              tableId={tableId}
              to={account}
              player={seat.name}
              c={c}
              waiting={waiting}
              last={table.answers?.find(a => a.to === account)}
            />
          ) : (
            <>
              <div className="lead-row">
                {own ? (
                  <p>
                    Your character as the party sees it.
                    <span className="lead-more"> Your notes stay private.</span>
                  </p>
                ) : (
                  <p>
                    Only {seat.name} can change this sheet.
                    <span className="lead-more"> It follows their changes.</span>
                  </p>
                )}
              </div>
              {own && <Suggestions tableId={tableId} waiting={waiting} assigned={c} />}
            </>
          )
        }
      />
    </div>
  )
}

/* ---------------------------------------------------------------- GM ---- */

/** The GM's draft of a change to a player's character, and what is waiting for the player. */
function Suggest({
  tableId,
  to,
  player,
  c,
  waiting,
  last
}: {
  tableId: string
  to: string
  /** Who plays it, and alone may change it. */
  player: string
  c: Character
  waiting: Suggestion[]
  /** What the player did with the last one they settled, which a newer one may have followed. */
  last?: Answer | undefined
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [lost, setLost] = useState(false)
  const d = derive(c)
  const max = {
    hp: d.hp?.value ?? 0,
    stress: d.stress.value,
    hope: d.hopeMax,
    armor: d.armorScore.value
  }
  const parts = draft ? partsOf(c, draft) : null
  const send = () => {
    if (!parts) return
    const heard = sendTo(tableId, { type: 'suggest', to, ...parts })
    setLost(!heard)
    if (heard) setDraft(null)
  }
  const name = c.name || 'this character'
  return (
    <section className="suggest" aria-label="Suggest a change">
      <div className="lead-row">
        <p>
          Only {player} can change this sheet.
          <span className="lead-more">
            {' '}
            You can suggest a change, and they choose whether to apply it.
          </span>
        </p>
        {!draft && (
          <Button native>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDraft(draftOf(c))
              }}
            >
              Suggest a change
            </button>
          </Button>
        )}
      </div>
      {waiting.length > 0 && (
        <ul className="suggestions">
          {waiting.map(s => (
            <li key={s.id} className="suggestion">
              <SuggestionText s={s} c={c} />
              <span className="suggestion-acts">
                <small className="of">Waiting for the player</small>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    onClick={() => setLost(!sendTo(tableId, { type: 'resolve', id: s.id }))}
                  >
                    Withdraw
                  </button>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {draft ? (
        <div className="suggest-form">
          <p className="says">
            Set the marks and project countdowns as they should be after the change, or write what
            you suggest.
          </p>
          <div>
            <dl className="mark-rows">
              {SUGGESTED_MARKS.filter(k => max[k] > 0).map(k => (
                <div key={k}>
                  <dt>{MARK_LABEL[k].replace(' marked', '')}</dt>
                  <dd>
                    <Track
                      kind={k}
                      label={`Suggested ${MARK_LABEL[k]} for ${name}`}
                      value={draft.marks[k]}
                      max={max[k]}
                      onChange={n => setDraft({ ...draft, marks: { ...draft.marks, [k]: n } })}
                    />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="facets">
              {CONDITIONS.map(x => {
                const on = draft.conditions.includes(x)
                return (
                  <Button native key={x}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          conditions: on
                            ? draft.conditions.filter(y => y !== x)
                            : [...draft.conditions, x]
                        })
                      }
                    >
                      {x}
                    </button>
                  </Button>
                )
              })}
            </div>
          </div>
          <div>
            {draft.projects.length > 0 && (
              <ul className="offers" aria-label="Projects">
                {draft.projects.map(p => (
                  <DraftProject
                    key={p.id}
                    p={p}
                    put={next =>
                      setDraft({
                        ...draft,
                        projects: draft.projects.map(x => (x.id === p.id ? next : x))
                      })
                    }
                  />
                ))}
              </ul>
            )}
            <textarea
              aria-label="A note for the player"
              placeholder="A note for the player (optional): what happened, or a change to make by hand"
              rows={3}
              maxLength={500}
              value={draft.note}
              onChange={e => setDraft({ ...draft, note: e.target.value })}
            />
            <div className="side-acts">
              <Button native>
                <button type="button" className="btn" disabled={!parts} onClick={send}>
                  Send suggestion
                </button>
              </Button>
              <Button native>
                <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
                  Cancel
                </button>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="says" role="status">
          {waiting.length > 0
            ? 'It waits on their sheet until they apply it or turn it down.'
            : last &&
              `They ${last.applied ? 'took' : 'turned down'} your suggestion at ${new Date(last.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`}
        </p>
      )}
      {lost && (
        <p className="live-error" role="alert">
          Not connected to the campaign. Try again in a moment.
        </p>
      )}
    </section>
  )
}

/** One of the character's projects in the draft: what is ticked, how long it runs, and whether it takes a roll. */
function DraftProject({ p, put }: { p: ProjectChange; put: (p: ProjectChange) => void }) {
  return (
    <li>
      <span>
        <b>{p.name}</b>
        <small>{leftText(p)}</small>
      </span>
      <span className="stepper" title="The countdown you set for it">
        <Button native>
          <button
            type="button"
            aria-label={`Shorter countdown for ${p.name}`}
            disabled={p.start <= 1}
            onClick={() => put(resize(p, p.start - 1))}
          >
            −
          </button>
        </Button>
        <span className="stepper-val">
          <b>{p.start}</b>
          Countdown
        </span>
        <Button native>
          <button
            type="button"
            aria-label={`Longer countdown for ${p.name}`}
            disabled={p.start >= MAX_START}
            onClick={() => put(resize(p, p.start + 1))}
          >
            +
          </button>
        </Button>
      </span>
      <ProjectBoxes p={p} set={put} />
      <Button native>
        <button
          type="button"
          className="facet"
          aria-pressed={p.roll}
          onClick={() => put({ ...p, roll: !p.roll })}
        >
          Action roll to advance
        </button>
      </Button>
    </li>
  )
}
