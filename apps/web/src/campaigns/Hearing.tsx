/**
 * How a player wants to hear about sessions, asked on their campaign's Overview, where joining
 * lands them: the kit's `<st-hear-how>`, the same on every site. Kith.town keeps the answer
 * (`/api/tables/<id>/kith/hearing/`); once there is one, nothing shows.
 */
import { type CampaignHearing, HearHow, type HearingSend } from 'kithtown/kith/ui/react/hear-how'
import { useCallback } from 'react'
import { KITH_AWAY } from './parts'

export function Hearing({ id }: { id: string }) {
  // The same function while the campaign is the same: a new one reads again.
  const send = useCallback<HearingSend>(
    async by => {
      const res = await fetch(`/api/tables/${id}/kith/hearing/`, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...(by && {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            by,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
          })
        })
      }).catch(() => null)
      const said = (await res?.json().catch(() => null)) as
        | { hearing?: CampaignHearing | null; errorMessage?: string }
        | null
        | undefined
      if (!res?.ok || !said) throw new Error(said?.errorMessage ?? KITH_AWAY)
      return said.hearing ?? null
    },
    [id]
  )
  return <HearHow className="kith-block" send={send} />
}
