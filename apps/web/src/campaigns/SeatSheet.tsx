/**
 * A player's full sheet inside a campaign (docs/adr/004-live-table.md):
 * everyone in the campaign can read every character the players brought, as
 * the room has it (notes are never sent). Its owner changes it in the Builder,
 * and the GM here: each GM edit is saved to the player's account and marked as
 * one on the sheet's Log (`gmCopy.ts`).
 */

import type { GmCopyState } from 'kithtown/saving/browser'
import { Button } from 'kithtown/ui/react/button'
import { useState, useSyncExternalStore } from 'react'
import { callName } from '../builder/callName'
import type { Character } from '../builder/character'
import { Waiting } from '../builder/Halves'
import { partyOf } from '../builder/party'
import Sheet, { PAGE_NAMES } from '../builder/Sheet'
import type { SheetPage } from '../builder/store'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import type { TableSnapshot } from '../table/protocol'
import { useTable } from '../table/socket'
import { TableStop } from '../table/stop'
import type { Campaign } from './campaign'
import { useGmCopy } from './gmCopy'
import { GmSync, seatCharacters, useCampaignTable } from './LiveTable'
import { Told } from './parts'
import { href } from './store'

const useSession = () => useSyncExternalStore(subscribeSession, sessionState)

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
          pc={a => href.pc(c.id, a)}
          page={page}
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
          why={session.status === 'loading' && session.failed ? SESSION_UNKNOWN : undefined}
        />
      )}
    </>
  )
}

const Opening = ({ why }: { why?: string | undefined }) => (
  <Waiting of="tabs" why={why}>
    Opening the campaign…
  </Waiting>
)

function SeatSheet({
  tableId,
  table,
  account,
  back,
  pc,
  page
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
  const seat = table.seats.find(s => s.accountId === account)
  const c = seat ? (seatCharacters([seat]).get(account) ?? null) : null
  const gm = table.you.role === 'gm'
  const own = table.you.accountId === account
  const campaign = table.name || 'Untitled campaign'
  const copy = useGmCopy(tableId, account, c, gm && !own)
  const shown = `${account}:${c?.id}`
  /** The sheet the GM pressed "GM edit" on; the next one they open is only read. */
  const [editing, setEditing] = useState<string | null>(null)
  /** The GM's copy, while they edit it. */
  const edited = editing === shown ? copy.item : null
  usePageTitle(
    page !== 'sheet' && PAGE_NAMES[page],
    c ? callName(c) : seat?.name,
    table.name.trim() || 'Untitled campaign'
  )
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
  return (
    <div className="camp seat-sheet">
      <Sheet
        key={c.id}
        c={edited ?? c}
        readOnly={!edited}
        gm={gm && !own ? { edits: copy.edits } : null}
        party={partyOf(table, account, { campaign: back, sheet: pc })}
        page={page}
        at={p => `${pc(account)}${p === 'sheet' ? '' : `${p}/`}`}
        table={{
          back: way,
          line: `Played by ${seat.name}`,
          actions: own && (
            <a className="act" href={`/build/c/${c.id}/`}>
              Edit
            </a>
          )
        }}
        lead={
          gm && !own ? (
            <GmLead
              player={seat.name}
              copy={copy}
              editing={edited !== null}
              setEditing={on => setEditing(on ? shown : null)}
            />
          ) : (
            <div className="lead-row">
              {own ? (
                <p>
                  This is what the party sees.
                  <span className="lead-more"> Your notes are private.</span>
                </p>
              ) : (
                <p>Only {seat.name} and the GM can change this sheet.</p>
              )}
            </div>
          )
        }
      />
    </div>
  )
}

/* ---------------------------------------------------------------- GM ---- */

/** Over a player's sheet, for the GM: the way into editing it, and whether it is saved. */
function GmLead({
  player,
  copy,
  editing,
  setEditing
}: {
  player: string
  copy: GmCopyState<Character>
  editing: boolean
  setEditing: (editing: boolean) => void
}) {
  const said =
    copy.status === 'refused'
      ? `Not saved: ${copy.why}.`
      : copy.status === 'failed'
        ? copy.item
          ? 'Not saved yet. Trying again.'
          : 'This sheet can’t be edited right now.'
        : copy.status === 'gone'
          ? `This character isn’t saved in ${player}’s account, so it can’t be edited.`
          : editing
            ? copy.status === 'saving'
              ? 'Saving…'
              : 'Saved'
            : `What you change is on ${player}’s Log as a GM edit.`
  return (
    <div className="lead-row">
      <p role="status">{said}</p>
      <Button native>
        <button
          type="button"
          className="btn"
          disabled={!editing && !copy.item}
          onClick={() => setEditing(!editing)}
        >
          {editing ? 'Done' : 'GM edit'}
        </button>
      </Button>
    </div>
  )
}
