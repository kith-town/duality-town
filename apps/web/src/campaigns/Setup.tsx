/** A new campaign's Overview: what to do first, in order. Each is ticked once it is done, and the rows go with the last. */
import { type ReactNode, useEffect, useId, useRef } from 'react'
import type { Campaign } from './campaign'
import type { useCampaignName } from './campaignName'
import { InvitePress } from './Invite'
import { useCampaignTable, useTableAwaited } from './LiveTable'
import { useAfterPress } from './useEdit'

/** Whether the campaign has been opened to players, or has PCs without. */
export function useInvited(c: Campaign): boolean {
  const info = useCampaignTable(c)
  const awaited = useTableAwaited(c)
  return info !== null || c.party.length > 0 || awaited
}

/** Whether there is still a first step to take. */
export const settingUp = (c: Campaign, invited: boolean): boolean =>
  !c.name.trim() || !invited || c.encounters.length === 0

function Row({ n, done, children }: { n: number; done: boolean; children: ReactNode }) {
  return (
    <li className={done ? 'done' : undefined}>
      <span className="setup-n">
        <span aria-hidden="true">{done ? '✓' : n}</span>
        {done && <span className="sr-only">Done:</span>}
      </span>
      {children}
    </li>
  )
}

export function Setup({
  c,
  name,
  naming,
  setNaming,
  invited,
  build
}: {
  c: Campaign
  name: ReturnType<typeof useCampaignName>
  /** The name is being typed: its field stays, and the rows with it, until they leave it. */
  naming: boolean
  setNaming: (naming: boolean) => void
  invited: boolean
  /** Makes the first encounter and opens it. */
  build: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLOListElement>(null)
  const label = useId()
  const named = !!c.name.trim()
  const afterPress = useAfterPress()
  const built = c.encounters.length > 0
  useEffect(() => {
    // Only as the page is arrived at, and never where that would bring a phone's keyboard up.
    const lost = !document.activeElement || document.activeElement === document.body
    if (lost && !window.matchMedia('(pointer: coarse), (max-width: 60rem)').matches)
      field.current?.focus({ preventScroll: true })
  }, [])
  return (
    <ol className="setup" aria-label="Set up the campaign" ref={rows}>
      <Row n={1} done={named && !naming}>
        <div>
          <h2 id={label}>Name it</h2>
          {named && !naming ? (
            <p className="says">{c.name}</p>
          ) : (
            <input
              ref={field}
              value={name.value}
              maxLength={name.max}
              placeholder="Campaign name"
              aria-label="Campaign name"
              onFocus={() => setNaming(true)}
              onChange={e => name.type(e.target.value)}
              onBlur={() => {
                // Kept at once, for the button they may be pressing; the rows move after it.
                name.done()
                afterPress(() => setNaming(false))
              }}
              onKeyDown={e => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return
                e.preventDefault()
                // On to the next step; with nothing to press there, only out of the field.
                e.currentTarget.blur()
                rows.current?.querySelector<HTMLElement>('li:not(:first-child) button')?.focus()
              }}
            />
          )}
        </div>
      </Row>
      <Row n={2} done={invited}>
        <div>
          <h2>Invite players</h2>
          <p className="says">They pick a character when they join.</p>
        </div>
        <InvitePress c={c} brief first={!invited} />
      </Row>
      <Row n={3} done={built}>
        <h2>Build an encounter</h2>
        {!built && (
          <button type="button" className={invited ? 'btn' : 'btn ghost'} onClick={build}>
            Build<span className="sr-only"> the first encounter</span>
          </button>
        )}
      </Row>
    </ol>
  )
}
