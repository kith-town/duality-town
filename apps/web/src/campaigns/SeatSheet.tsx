/**
 * A player's full sheet inside a campaign (docs/adr/004-live-table.md):
 * everyone in the campaign can read every character the players brought, as
 * the room has it (notes are never sent), but only its owner changes it, in
 * the Builder. The GM can suggest a change; the owner applies it to their own
 * sheet or turns it down (`Suggestions`).
 */

import { Button } from 'kithtown/ui/react/button'
import { useState, useSyncExternalStore } from 'react'
import { describeMarks, summarize } from '../builder/changes'
import { type Character, CONDITIONS, derive, MAX_HOPE, type Play } from '../builder/character'
import { Track } from '../builder/marks'
import { ProjectBoxes } from '../builder/ProjectsCard'
import { partyOf } from '../builder/party'
import { leftText, MAX_START } from '../builder/projects'
import Sheet from '../builder/Sheet'
import type { SheetPage } from '../builder/store'
import { updateCharacter, useCharacters } from '../builder/store'
import { useSyncStatus as useCharacterSync } from '../builder/sync'
import { type Toast, UndoToast } from '../builder/UndoToast'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { SUGGESTED_MARKS, type Suggestion, type TableSnapshot } from '../table/protocol'
import { sendTo, useTable } from '../table/socket'
import type { Campaign } from './campaign'
import { GmSync, seatCharacters, useCampaignTable } from './LiveTable'
import { href } from './store'
import {
  applySuggestion,
  changesSheet,
  type Draft,
  draftOf,
  linesOf,
  MARK_LABEL,
  partsOf,
  resize,
} from './suggestions'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

/** `/campaigns/g/<id>/pc/<account>/`: a player's sheet, opened from the GM's party. */
export function GmSeatSheet({
  c,
  account,
  page,
}: {
  c: Campaign
  account: string
  page: SheetPage
}) {
  const info = useCampaignTable(c)
  const { table } = useTable(info?.id ?? null)
  const back = href.campaignTab(c.id, 'party')
  return (
    <>
      <GmSync c={c} />
      {info && table ? (
        <SeatSheet
          tableId={info.id}
          table={table}
          account={account}
          back={back}
          pc={(a) => href.pc(c.id, a)}
          page={page}
        />
      ) : (
        <Missing
          back={back}
          text={info ? 'Opening the campaign…' : 'This campaign has no players.'}
        />
      )}
    </>
  )
}

/** `/campaigns/t/<table>/pc/<account>/`: a fellow player's sheet, opened from the party. */
export function TableSeatSheet({
  table: id,
  account,
  page,
}: {
  table: string
  account: string
  page: SheetPage
}) {
  const session = useSession()
  const { status, table } = useTable(session.status === 'signedIn' ? id : null)
  const back = href.table(id)
  if (session.status === 'signedOut')
    return (
      <div className="camp-missing">
        <h1>Campaign</h1>
        <p>Sign in to see the party's sheets.</p>
        <Button native variant="primary">
          <button type="button" className="btn gold" onClick={signIn}>
            Sign in
          </button>
        </Button>
      </div>
    )
  if (status === 'ended' || status === 'refused')
    return <Missing back={href.list} text="You are not in this campaign." />
  if (!table) return <Missing back={back} text="Opening the campaign…" />
  return (
    <SeatSheet
      tableId={id}
      table={table}
      account={account}
      back={back}
      pc={(a) => href.tablePc(id, a)}
      page={page}
    />
  )
}

function Missing({ back, text }: { back: string; text: string }) {
  return (
    <div className="camp-missing">
      <p className="muted">
        {text} <a href={back}>Back</a>
      </p>
    </div>
  )
}

function SeatSheet({
  tableId,
  table,
  account,
  back,
  pc,
  page,
}: {
  tableId: string
  table: TableSnapshot
  account: string
  back: string
  /** A party member's sheet in this campaign. */
  pc: (account: string) => string
  /** Which of the sheet's pages the address shows. */
  page: SheetPage
}) {
  const seat = table.seats.find((s) => s.accountId === account)
  const c = seat ? (seatCharacters([seat]).get(account) ?? null) : null
  const gm = table.you.role === 'gm'
  const own = table.you.accountId === account
  const waiting = table.suggestions.filter((s) => s.to === account)
  if (!seat) return <Missing back={back} text="This player has left the campaign." />
  if (!c)
    return (
      <div className="camp seat-sheet">
        <p className="muted">
          <a href={back}>‹ {table.name || 'Untitled campaign'}</a>
        </p>
        <p className="camp-empty static">{seat.name} has not chosen a character yet.</p>
      </div>
    )
  const campaign = table.name || 'Untitled campaign'
  return (
    <div className="camp seat-sheet">
      <Sheet
        key={c.id}
        c={c}
        readOnly
        party={partyOf(table, account, { campaign: back, sheet: pc })}
        page={page}
        at={(p) => `${pc(account)}${p === 'sheet' ? '' : `${p}/`}`}
        table={{
          back: { href: back, label: campaign },
          line: (
            <>
              <span className={`live-dot ${seat.online ? 'on' : ''}`} aria-hidden="true" />
              Played by {seat.name}
              {seat.online ? '' : ' (away)'}
            </>
          ),
          actions: own ? (
            <a className="btn on-plum-ghost" href={`/build/c/${c.id}/`}>
              Edit in the Builder
            </a>
          ) : undefined,
          notice: (
            <>
              <p className="shared-note">
                {own
                  ? 'Your character as the party sees it. Your notes stay private.'
                  : gm
                    ? `Only ${seat.name} can change this sheet. You can suggest a change, and they choose whether to apply it.`
                    : `Only ${seat.name} can change this sheet. It follows their changes.`}
              </p>
              {gm && <Suggest tableId={tableId} to={account} c={c} waiting={waiting} />}
              {own && <Suggestions tableId={tableId} waiting={waiting} assigned={c} />}
            </>
          ),
        }}
      />
    </div>
  )
}

/* ---------------------------------------------------------------- GM ---- */

/** The GM's draft of a change to a player's character, and what is waiting for the player. */
function Suggest({
  tableId,
  to,
  c,
  waiting,
}: {
  tableId: string
  to: string
  c: Character
  waiting: Suggestion[]
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sent, setSent] = useState(false)
  const d = derive(c)
  const max = {
    hp: d.hp?.value ?? 0,
    stress: d.stress.value,
    hope: MAX_HOPE,
    armor: d.armorScore.value,
  }
  const parts = draft ? partsOf(c, draft) : null
  const send = () => {
    if (!parts) return
    if (sendTo(tableId, { type: 'suggest', to, ...parts })) {
      setDraft(null)
      setSent(true)
    }
  }
  const name = c.name || 'this character'
  return (
    <section className="suggest" aria-label="Suggest a change">
      {waiting.length > 0 && (
        <ul className="suggestions">
          {waiting.map((s) => (
            <li key={s.id} className="suggestion">
              <SuggestionText s={s} c={c} />
              <span className="suggestion-acts">
                <span className="stat-label">Waiting for the player</span>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    onClick={() => sendTo(tableId, { type: 'resolve', id: s.id })}
                  >
                    Withdraw
                  </button>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!draft ? (
        <div className="suggest-start">
          <Button native variant="primary">
            <button
              type="button"
              className="btn gold"
              onClick={() => {
                setDraft(draftOf(c))
                setSent(false)
              }}
            >
              Suggest a change
            </button>
          </Button>
          {sent && (
            <span className="live-line" role="status">
              Sent. It waits on their sheet until they apply it or turn it down.
            </span>
          )}
        </div>
      ) : (
        <div className="suggest-form">
          <p className="live-line">
            Set the marks and project countdowns as they should be after the change, or write what
            you suggest.
          </p>
          <dl className="party-card-tracks">
            {SUGGESTED_MARKS.filter((k) => max[k] > 0).map((k) => (
              <div key={k}>
                <dt>{MARK_LABEL[k].replace(' marked', '')}</dt>
                <dd>
                  <Track
                    kind={k}
                    label={`Suggested ${MARK_LABEL[k]} for ${name}`}
                    value={draft.marks[k]}
                    max={max[k]}
                    onChange={(n) => setDraft({ ...draft, marks: { ...draft.marks, [k]: n } })}
                  />
                </dd>
              </div>
            ))}
          </dl>
          <span className="conditions">
            {CONDITIONS.map((x) => {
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
                          ? draft.conditions.filter((y) => y !== x)
                          : [...draft.conditions, x],
                      })
                    }
                  >
                    {x}
                  </button>
                </Button>
              )
            })}
          </span>
          {draft.projects.length > 0 && (
            <ul className="suggest-projects" aria-label="Projects">
              {draft.projects.map((p) => {
                const put = (next: typeof p) =>
                  setDraft({
                    ...draft,
                    projects: draft.projects.map((x) => (x.id === p.id ? next : x)),
                  })
                return (
                  <li key={p.id}>
                    <span className="suggest-project-name">
                      <b>{p.name}</b>
                      <small>{leftText(p)}</small>
                    </span>
                    <ProjectBoxes p={p} set={put} />
                    <span className="inv-count" title="The countdown you set for it">
                      <span className="stat-label">Countdown</span>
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
                      <b className="suggest-size">{p.start}</b>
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
              })}
            </ul>
          )}
          <textarea
            aria-label="A note for the player"
            placeholder="A note for the player (optional): what happened, or a change to make by hand"
            maxLength={500}
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
          <div className="live-actions">
            <Button native variant="primary">
              <button type="button" className="btn gold" disabled={!parts} onClick={send}>
                Send suggestion
              </button>
            </Button>
            <Button native variant="quiet">
              <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------- Player ---- */

function SuggestionText({ s, c }: { s: Suggestion; c: Character | null }) {
  const lines = linesOf(s, c)
  return (
    <span className="suggestion-text">
      {lines.map((l) => (
        <b key={l}>{l}</b>
      ))}
      {s.note && <q>{s.note}</q>}
    </span>
  )
}

/**
 * The GM's suggestions for the player's own character. Applying one changes
 * the sheet in the Builder (which sends it on to the campaign); turning it
 * down only clears it.
 */
export function Suggestions({
  tableId,
  waiting,
  assigned,
}: {
  tableId: string
  waiting: Suggestion[]
  /** The character the player brought, as the room has it. */
  assigned: Character
}) {
  useCharacterSync()
  const characters = useCharacters()
  const mine = characters.find((x) => x.id === assigned.id) ?? null
  /** The marks the last applied suggestion changed, as they were before: Undo puts them back. */
  const [back, setBack] = useState<{ id: string; play: Partial<Play> } | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const settle = (s: Suggestion, apply: boolean) => {
    if (apply && mine && changesSheet(s)) {
      const was = mine.play
      const now = applySuggestion(mine, s).play
      const keys = (Object.keys(now) as (keyof Play)[]).filter((k) => now[k] !== was[k])
      updateCharacter(mine.id, (x) => applySuggestion(x, s))
      setBack({ id: mine.id, play: Object.fromEntries(keys.map((k) => [k, was[k]])) })
      setToast((t) => ({
        text: summarize(['Applied your GM’s suggestion', ...describeMarks(was, now)]),
        n: (t?.n ?? 0) + 1,
      }))
    }
    sendTo(tableId, { type: 'resolve', id: s.id })
  }
  const undo = () => {
    if (back) updateCharacter(back.id, (x) => ({ ...x, play: { ...x.play, ...back.play } }))
    setBack(null)
    setToast(null)
  }
  // The toast outlives the list: applying the last suggestion empties it.
  const toastEl = <UndoToast toast={toast} onUndo={undo} onClose={() => setToast(null)} />
  if (!waiting.length) return toastEl
  return (
    <>
      <section className="suggest mine" aria-label="Suggestions from your GM">
        <h2 className="pane-head">
          Suggested by your GM<span className="stat-label">{waiting.length}</span>
        </h2>
        <ul className="suggestions">
          {waiting.map((s) => (
            <li key={s.id} className="suggestion">
              <SuggestionText s={s} c={mine ?? assigned} />
              <span className="suggestion-acts">
                <Button native size="sm" variant="primary">
                  <button
                    type="button"
                    className="mini gold"
                    disabled={changesSheet(s) && !mine}
                    title={
                      changesSheet(s) && !mine
                        ? 'This character is on another device: apply it there'
                        : undefined
                    }
                    onClick={() => settle(s, true)}
                  >
                    {changesSheet(s) ? 'Apply' : 'Done'}
                  </button>
                </Button>
                <Button native size="sm">
                  <button type="button" className="mini" onClick={() => settle(s, false)}>
                    Turn down
                  </button>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </section>
      {toastEl}
    </>
  )
}
