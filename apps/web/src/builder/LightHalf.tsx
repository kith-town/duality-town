/**
 * The light half of the sheet: what you do, a page at a time. Play is what a turn needs; Features,
 * Gear, Story and Log are the rest of the character, and in a campaign the Party comes last. Each
 * page is a real address. Paper has them all, one after another, but for the Log and the Party.
 */
import { MAX_LEVEL } from './character'
import type { Desk } from './desk'
import { FeaturesPane } from './FeaturesPane'
import { GearPane } from './GearPane'
import { Note } from './Note'
import { PartyPane } from './PartyPane'
import { DeckPane, PlayPane } from './PlayPane'
import type { RollLog } from './rollLog'
import type { AtTable } from './Sheet'
import { SheetLog } from './SheetLog'
import { Unfinished } from './StillToChoose'
import { StoryPane } from './StoryPane'
import { href, type SheetPage } from './store'
import type { Printing } from './usePrinting'

/** The level on the seam between the halves, in the site's own mark: half dark, half gold. */
function Seal({ level, tier }: { level: number; tier: number }) {
  const long = level > 9
  return (
    <div className="seal">
      <Note label={`Level ${level}, tier ${tier}`} title={`Level ${level}`} text={`Tier ${tier}.`}>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <polygon
            className="seal-all"
            points="32,4 48.5,9.3 58.6,23.3 58.6,40.7 48.5,54.7 32,60 15.5,54.7 5.4,40.7 5.4,23.3 15.5,9.3"
          />
          <path className="seal-half" d="M32 4 48.5 9.3 58.6 23.3V40.7L48.5 54.7 32 60Z" />
          <text className="seal-word" x="30" y="37.5" textAnchor="end">
            Lv
          </text>
          <text className={long ? 'seal-n long' : 'seal-n'} x="34" y={long ? 38.5 : 41}>
            {level}
          </text>
        </svg>
      </Note>
    </div>
  )
}

/** What the owner does with the whole sheet, or a reader. */
function Acts({
  desk: { c, d, readOnly },
  ready,
  table,
  rest,
  share
}: {
  desk: Desk
  ready: boolean
  table: AtTable | null
  rest: () => void
  share: () => void
}) {
  if (readOnly)
    return (
      <div className="acts">
        {table?.actions}
        <button type="button" className="act" onClick={() => window.print()}>
          Print
        </button>
      </div>
    )
  return (
    <div className="acts">
      {ready && d.level < MAX_LEVEL && (
        <a className="act" href={href.level(c.id)}>
          Level up
        </a>
      )}
      <a className="act" href={href.build(c.id)}>
        Edit
      </a>
      <button type="button" className="act" onClick={rest}>
        Rest
      </button>
      <button type="button" className="act" aria-label="Print and share" onClick={share}>
        Share
      </button>
    </div>
  )
}

export function LightHalf({
  desk,
  page,
  pages,
  at,
  ready,
  table,
  notice,
  log,
  printing,
  rest,
  share
}: {
  desk: Desk
  page: SheetPage
  pages: readonly (readonly [SheetPage, string])[]
  /** Each page's address. */
  at: (p: SheetPage) => string
  /** Whether every step of building them is done. */
  ready: boolean
  table: AtTable | null
  /** The GM's suggestions, on the player's own sheet. */
  notice: React.ReactNode
  log: RollLog['log']
  printing: Printing
  rest: () => void
  share: () => void
}) {
  const { c, d, play, quiet, readOnly, party } = desk
  /** Off its own page a pane is there for paper only. */
  const pane = (p: SheetPage) => (page === p ? 'pane-on' : 'print-only')
  return (
    <div className="half-light">
      <Seal level={d.level} tier={d.tier} />
      <div className="sheet-bar">
        <nav className="sheet-tabs" aria-label="Sheet pages">
          {pages.map(([id, label]) => (
            <a key={id} href={at(id)} aria-current={page === id ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <Acts desk={desk} ready={ready} table={table} rest={rest} share={share} />
      </div>
      {(notice || (!ready && !readOnly)) && (
        <div className="seat-notice">
          {notice}
          {!ready && !readOnly && <Unfinished c={c} />}
        </div>
      )}
      <div className={`play-top ${pane('sheet')}`}>
        <PlayPane desk={desk} />
      </div>
      {/* Paper runs all of these on in columns. */}
      <div className="flow">
        <div className={pane('sheet')}>
          <DeckPane desk={desk} />
        </div>
        <div className={pane('features')}>
          <FeaturesPane desk={desk} />
        </div>
        <div className={pane('gear')}>
          <GearPane desk={desk} />
        </div>
        <div className={pane('story')}>
          <StoryPane
            c={c}
            d={d}
            play={play}
            quiet={quiet}
            readOnly={readOnly}
            printing={printing}
          />
        </div>
      </div>
      {page === 'log' && <SheetLog c={c} log={log} readOnly={readOnly} />}
      {page === 'party' && <PartyPane party={party} />}
    </div>
  )
}
