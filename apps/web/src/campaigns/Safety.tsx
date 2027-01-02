/**
 * A campaign's Safety tab, for its GM and its players alike: the kit's
 * `<st-safety>`, the same on every site. Kith.town keeps the lines and veils, the
 * codes of conduct and the suggestions (`/api/tables/<id>/kith/safety/`,
 * `src/server/kithTables.ts`); the X-Card's button floats on the page (`table/stop.tsx`).
 */
import { Safety, type SafetySend } from 'kithtown/kith/ui/react/safety'
import { useCallback } from 'react'
import type { Campaign } from './campaign'
import { InvitePress } from './Invite'
import { AskGmToLink, LinkKith } from './LinkKith'
import { OnceOpen } from './LiveTable'
import { KITH_AWAY } from './parts'

type Answer = { safety?: Awaited<ReturnType<SafetySend>>; errorMessage?: string }

/** The Safety tab of live table `id`. */
export function TableSafety({ id, runs = false }: { id: string; runs?: boolean }) {
  // The same function while the table is the same: a new one reads again.
  const send = useCallback<SafetySend>(
    async change => {
      const res = await fetch(`/api/tables/${id}/kith/safety/`, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...(change && {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(change)
        })
      }).catch(() => null)
      const said = (await res?.json().catch(() => null)) as Answer | null | undefined
      if (!res?.ok || !said) throw new Error(said?.errorMessage ?? KITH_AWAY)
      return said.safety ?? null
    },
    [id]
  )
  return (
    <section className="camp-safety" aria-label="Safety">
      <Safety xCard runs={runs} send={send} />
      <AskGmToLink id={id} />
    </section>
  )
}

/** The GM's: their campaign has its safety tools once it is open to players. */
export function CampaignSafety({ c }: { c: Campaign }) {
  return (
    <OnceOpen
      c={c}
      soon={
        <div className="soon">
          <p className="says">
            The X-Card, lines and veils, and your code of conduct are here once you invite players.
          </p>
          <InvitePress c={c} brief />
        </div>
      }
      away="This campaign’s safety tools can’t be reached just now."
      waiting={
        <section className="camp-safety" aria-label="Safety">
          <Safety xCard runs />
        </section>
      }
    >
      {info => (
        <>
          <TableSafety key={info.kithCampaignId ?? ''} id={info.id} runs />
          <LinkKith info={info} name={c.name} />
        </>
      )}
    </OnceOpen>
  )
}
