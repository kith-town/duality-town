/**
 * What stands in a page's halves while it is on its way: the kit's ghost boxes (`<st-ghost>`),
 * where its words will be. They show after half a second. `components/PageGhosts.astro` draws the
 * same before any script runs, and these go on from there without a blink.
 */
import { Ghost } from 'kithtown/ui/react/ghost'
import { type CSSProperties, type ReactNode, useState } from 'react'

/** What is coming: rows of characters, cards, or a sheet's or campaign's tabs over its blocks. */
export type Coming = 'characters' | 'cards' | 'tabs'

/** How long a page waits before its ghosts show, as the kit has it. */
const LATE = 500

/** When this wait began: the first one with the page itself. */
let began = 0

/** The delay left of a wait that goes on from the one on the page, if one is: below 0 once it shows. */
export function delayLeft(): string {
  const now = performance.now()
  if (!document.querySelector('main [data-waiting-page]')) began = now
  return `${Math.round(LATE - (now - began))}ms`
}

const wide = (width: string) => ({ '--st-ghost-width': width }) as CSSProperties
const FACE = { '--st-ghost-width': '4rem', '--st-ghost-height': '4rem' } as CSSProperties

const times = (n: number, draw: (key: number) => ReactNode) =>
  Array.from({ length: n }, (_, i) => draw(i))

/** On the dark half: the page's name, unless it stands already, and a line on it. */
export function SideGhost({ named, label }: { named: boolean; label: string }) {
  return <Ghost heading={!named} lines={named ? 1 : 2} label={label} />
}

/** A few lines on their own, on a page whose name stands already. */
export function WaitingLines({ lines, label }: { lines: number; label: string }) {
  const [delay] = useState(delayLeft)
  return (
    <div
      className="waiting-lines"
      data-waiting-page=""
      style={{ '--st-ghost-delay': delay } as CSSProperties}
    >
      <Ghost lines={lines} label={label} />
    </div>
  )
}

/** On the light half: the first few of what is coming. */
export function LightGhosts({ of, style }: { of: Coming; style: CSSProperties }) {
  if (of === 'characters')
    return (
      <div className="light-in" data-ghosts="" style={style}>
        <ul className="roster-list">
          {times(3, key => (
            <li key={key} className="blk">
              <Ghost box label="" style={FACE} />
              <Ghost heading lines={2} label="" />
            </li>
          ))}
        </ul>
      </div>
    )
  return (
    <>
      {of === 'tabs' && (
        <div className="sheet-bar" style={style}>
          <div className="sheet-tabs ghost-tabs">
            {times(3, key => (
              <Ghost key={key} label="" style={wide('4.5rem')} />
            ))}
          </div>
        </div>
      )}
      <div className="light-in" data-ghosts="" style={style}>
        <div className="blocks">
          {times(4, key => (
            <div key={key} className="blk">
              <Ghost heading lines={3} label="" />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
