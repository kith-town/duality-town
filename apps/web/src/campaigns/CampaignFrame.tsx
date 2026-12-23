/**
 * A campaign's page, for its GM and its players alike, in the site's two halves (styles/halves.css).
 * The dark half is the campaign and all that is marked at its table: its name, Fear, the countdowns
 * and who is in it. It is the same on every tab, and none of it is said again on the light half,
 * which is one tab's page. The tabs stand on the name's own line, and at the end of it is what to
 * press next. All that is done through Kith.town has the last tab. Every site in the Kith.town
 * family gives its sheets and campaigns this shape.
 */
import type { ReactNode } from 'react'
import { Halves } from '../builder/Halves'

const TAB_NAMES = {
  overview: 'Overview',
  party: 'Party',
  table: 'Table',
  safety: 'Safety',
  notes: 'Notes',
  kith: 'Kith.town'
} as const

export function CampaignFrame<T extends keyof typeof TAB_NAMES>({
  side,
  seal,
  tabs,
  tab,
  to,
  counts = {},
  wants = {},
  acts,
  children
}: {
  /** The dark half. */
  side: ReactNode
  seal?: ReactNode
  tabs: readonly T[]
  tab: T
  to: (tab: T) => string
  counts?: Partial<Record<T, number>>
  /** A dot on a tab that has something to ask the reader, and what it asks. */
  wants?: Partial<Record<T, string | undefined>>
  /** At the end of the tabs' line: the one filled button comes last. */
  acts: ReactNode
  children: ReactNode
}) {
  return (
    <Halves className="camp" side={side}>
      {seal}
      <div className="sheet-bar">
        <nav className="sheet-tabs camp-tabs" aria-label="Campaign">
          {tabs.map(t => (
            <a key={t} href={to(t)} aria-current={t === tab ? 'page' : undefined}>
              {TAB_NAMES[t]}
              {counts[t] ? <small>{counts[t]}</small> : null}
              {wants[t] && (
                <i className="tab-wants" title={wants[t]}>
                  <span className="sr-only">, {wants[t]}</span>
                </i>
              )}
            </a>
          ))}
        </nav>
        <div className="acts">{acts}</div>
      </div>
      {children}
    </Halves>
  )
}

export type Member = {
  key: string
  name: string
  /** Their sheet, as the reader may see it. */
  sheet?: string | undefined
  /** After the name: who plays them, or what is known of them. */
  says?: string | undefined
  /** Whether their player has the campaign open; not said of a character with no player here. */
  online?: boolean | undefined
}

/** Who is in it, a line each. The Party tab has them in full. */
export function WhoIsIn({ members, children }: { members: Member[]; children?: ReactNode }) {
  const here = members.filter(m => m.online).length
  return (
    <section className={`camp-who${members.length ? ' some' : ''}`} aria-label="Who is in it">
      <div className="part-head">
        <h2>Party</h2>
        {here > 0 && <span className="of">{here} here now</span>}
      </div>
      {members.length > 0 && (
        <ul>
          {members.map(m => (
            <li key={m.key}>
              {m.sheet ? <a href={m.sheet}>{m.name}</a> : <b>{m.name}</b>}
              {m.says && <span className="of">{m.says}</span>}
              {m.online && <span className="live-dot on" title="On Duality.town now" />}
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  )
}
