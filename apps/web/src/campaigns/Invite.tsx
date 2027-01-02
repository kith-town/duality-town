/**
 * The party's invite: the GM makes one link for the campaign and shares it. Players who join stay
 * members until the GM removes them or deletes the campaign; the link can be replaced without
 * removing anyone. Once it is made, the campaign's dark half has the link to copy, and the Party tab
 * the rest.
 */
import { NextStep } from 'kithtown/kith/ui/react/next-step'
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState, useSyncExternalStore } from 'react'
import { Part } from '../builder/Part'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { useTable } from '../table/socket'
import { inviteLink, newInvite, openTable, useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable } from './LiveTable'
import { counted } from './parts'

/** Something asked of the server: whether it is still being asked, and what went wrong. */
function useAsked() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ask = async (f: () => Promise<unknown>) => {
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
  return { busy, error, ask }
}

function CopyLink({
  invite,
  className,
  children
}: {
  invite: string | undefined
  className: string
  children: ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const link = invite ? inviteLink(invite) : ''
  return (
    <Button native size="sm">
      <button
        type="button"
        className={className}
        disabled={!link}
        onClick={() =>
          void navigator.clipboard?.writeText(link).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }
      >
        {copied ? 'Copied' : children}
      </button>
    </Button>
  )
}

/** Kith.town keeps the campaign and has no invite for it now. */
const NO_INVITE =
  'This campaign isn’t taking new players on Kith.town, so it has no invite link just now.'

/** What inviting players does, said until one joins. */
function InviteHint() {
  return <p className="says">Send your players this link. They need an account to join.</p>
}

/**
 * The link to copy, or the press that makes one. `first`: it is what to do next here, so it is gold;
 * `brief`: what stands beside it says the rest.
 */
export function InvitePress({
  c,
  first = false,
  joined = false,
  brief = false
}: {
  c: Campaign
  first?: boolean
  /** Somebody has joined: the link is seldom wanted now. */
  joined?: boolean
  brief?: boolean
}) {
  const { status } = useSyncExternalStore(subscribeSession, sessionState)
  const { loaded } = useTables()
  const info = useCampaignTable(c)
  const { busy, error, ask } = useAsked()
  const look = first ? 'btn' : 'btn ghost'
  if (status === 'signedOut')
    return brief ? (
      <Button native>
        <button type="button" className={look} onClick={signIn}>
          Sign in to invite
        </button>
      </Button>
    ) : (
      <p className="says">
        <Button native>
          <button type="button" className="linkish" onClick={signIn}>
            Sign in
          </button>
        </Button>{' '}
        to invite players: they join from their own accounts and bring their characters.
      </p>
    )
  return (
    <>
      {info && !info.invite ? (
        <p className="says">{NO_INVITE}</p>
      ) : info ? (
        <CopyLink invite={info.invite} className={joined ? 'lnk' : look}>
          Copy invite link
        </CopyLink>
      ) : (
        <Button native>
          <button
            type="button"
            className={`${look}${loaded ? '' : ' held-place'}`}
            disabled={busy}
            onClick={() => void ask(() => openTable(c))}
          >
            Invite players
          </button>
        </Button>
      )}
      {error && (
        <p className="live-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

/** Under who is in it: the link, and what it is for until somebody has `joined`. */
export function InviteLink({ c, joined }: { c: Campaign; joined: boolean }) {
  const { status } = useSyncExternalStore(subscribeSession, sessionState)
  const info = useCampaignTable(c)
  return (
    <>
      <InvitePress c={c} joined={joined} />
      {!joined && status !== 'signedOut' && (!info || info.invite) && <InviteHint />}
    </>
  )
}

/** Whether campaign `c` has a link to send and nobody in it but its GM. */
export function useInviteFirst(c: Campaign): boolean {
  const info = useCampaignTable(c)
  return !!info?.invite && c.party.length === 0 && !info.waiting?.length
}

/** What a campaign with nobody in it but its GM leads with: its link (the kit's `<st-next-step>`). */
export function InviteFirst({ c }: { c: Campaign }) {
  const invite = useCampaignTable(c)?.invite
  return invite ? <NextStep className="kith-block" invite={inviteLink(invite)} /> : null
}

/** On the Party tab: the press that makes a link, then the link itself and a new one in its place. */
export function Invite({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const { status, table } = useTable(info?.id ?? null)
  const { busy, error, ask } = useAsked()
  if (!info)
    return (
      <Part name="Invite">
        <InviteLink c={c} joined={false} />
      </Part>
    )
  const seats = table?.seats ?? []
  return (
    <Part
      name="Invite"
      of={
        <span role="status">
          {status === 'live'
            ? seats.length
              ? counted(seats.length, 'player')
              : 'no players have joined yet'
            : status === 'ended'
              ? 'not connected'
              : 'connecting…'}
        </span>
      }
    >
      <div className="invite">
        {info.invite && (
          <>
            <input
              readOnly
              value={inviteLink(info.invite)}
              aria-label="Invite link"
              onFocus={e => e.target.select()}
            />
            <CopyLink invite={info.invite} className="mini">
              Copy link
            </CopyLink>
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                disabled={busy}
                onClick={() => void ask(() => newInvite(info.id))}
              >
                New link
              </button>
            </Button>
          </>
        )}
        {status === 'ended' && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => void ask(() => openTable(c))}
            >
              Reconnect
            </button>
          </Button>
        )}
      </div>
      <p className="says">
        {info.invite
          ? 'With a new link the old one stops working. Players who joined stay.'
          : NO_INVITE}
      </p>
      {error && (
        <p className="live-error" role="alert">
          {error}
        </p>
      )}
    </Part>
  )
}
