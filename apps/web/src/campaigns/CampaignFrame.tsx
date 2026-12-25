/**
 * A campaign's page, for its GM and its players alike, in the site's two halves (styles/halves.css).
 * The dark half is the campaign and all that is marked at its table: its name, Fear, the countdowns
 * and who is in it. It is the same on every tab, and none of it is said again on the light half,
 * which is one tab's page. The tabs stand on the name's own line, and at the end of it is what to
 * press next. All that is done through Kith.town has the last tab. Every site in the Kith.town
 * family gives its sheets and campaigns this shape.
 *
 * On a phone it opens as a sheet does (`builder/PhoneTop.tsx`): its name, the tabs, and Fear in the
 * row under them. The countdowns are on Overview alone, and the Party tab has who is in it.
 */
import type { ReactNode } from 'react'
import { Halves, PageName } from '../builder/Halves'
import { PHONE, PhoneTop } from '../builder/PhoneTop'
import { useMedia } from '../lib/useMedia'
import { Fear, FearRow } from './Fear'
import { NO_CHARACTER } from './parts'

export const TAB_NAMES = {
  overview: 'Overview',
  party: 'Party',
  prep: 'Prep',
  rules: 'Rules',
  wiki: 'Wiki',
  safety: 'Safety',
  notes: 'Notes',
  kith: 'Kith.town'
} as const

export function CampaignFrame<T extends keyof typeof TAB_NAMES>({
  back,
  name,
  fear,
  onFear,
  rests,
  countdowns,
  who,
  seal,
  tabs,
  tab,
  to,
  counts = {},
  wants = {},
  acts,
  children
}: {
  back: { href: string; label: string }
  /** Its heading, and the line under it. */
  name: ReactNode
  fear: number
  onFear?: (n: number) => void
  /** What rolls the Fear a rest gives. */
  rests?: ReactNode
  countdowns: ReactNode
  who: ReactNode
  /** The party's level and tier, on the seam. */
  seal?: ReactNode
  tabs: readonly T[]
  tab: T
  to: (tab: T) => string
  counts?: Partial<Record<T, number>>
  /** A dot on a tab that has something to ask the reader, and what it asks. */
  wants?: Partial<Record<T, string | undefined>>
  /** At the end of the tabs' line: the one filled button comes last. */
  acts?: ReactNode
  children: ReactNode
}) {
  const phone = useMedia(PHONE)
  const fearTo = onFear ? { onChange: onFear } : {}
  const links = tabs.map(t => ({
    key: t,
    href: to(t),
    here: t === tab,
    children: (
      <>
        {TAB_NAMES[t]}
        {counts[t] ? <small> {counts[t]}</small> : null}
        {wants[t] && (
          <i className="tab-wants" title={wants[t]}>
            <span className="sr-only">, {wants[t]}</span>
          </i>
        )}
      </>
    )
  }))
  return (
    <>
      {phone && (
        <PhoneTop
          back={back}
          name={name}
          after={seal}
          label="Campaign"
          tabs={links}
          className="camp-tabs"
        >
          <FearRow value={fear} rests={rests} {...fearTo} />
        </PhoneTop>
      )}
      <Halves
        className={phone ? `camp under-ph${tab === 'overview' ? '' : ' light-only'}` : 'camp'}
        side={
          phone ? (
            countdowns
          ) : (
            <>
              <PageName back={back} heading={name} />
              <Fear value={fear} {...fearTo} />
              {rests}
              {countdowns}
              {who}
            </>
          )
        }
      >
        {phone ? (
          tab === 'overview' &&
          acts && (
            <div className="sheet-bar">
              <div className="acts">{acts}</div>
            </div>
          )
        ) : (
          <>
            {seal}
            <div className="sheet-bar">
              <nav className="sheet-tabs camp-tabs" aria-label="Campaign">
                {links.map(l => (
                  <a key={l.key} href={l.href} aria-current={l.here ? 'page' : undefined}>
                    {l.children}
                  </a>
                ))}
              </nav>
              <div className="acts">{acts}</div>
            </div>
          </>
        )}
        {children}
      </Halves>
    </>
  )
}

export type Member = {
  key: string
  /** Their character, or null for a player with none yet. */
  name: string | null
  /** Their sheet, as the reader may see it. */
  sheet?: string | undefined
  /** Under the name: who plays them, or what is known of them. */
  says?: string | undefined
}

/** Who is in it, each character over who plays them. The Party tab has them in full. */
export function WhoIsIn({ members, children }: { members: Member[]; children?: ReactNode }) {
  if (!members.length && !children) return null
  return (
    <section className="camp-who" aria-label="Who is in it">
      <h2>Party</h2>
      {members.length > 0 && (
        <ul>
          {members.map(m => (
            <li key={m.key}>
              {m.sheet ? <a href={m.sheet}>{m.name}</a> : <b>{m.name ?? NO_CHARACTER}</b>}
              {m.says && <span className="of"> {m.says}</span>}
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  )
}
