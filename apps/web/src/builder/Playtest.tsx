/** The tag on what comes from The Void, wherever the Builder and the sheet show it. */
import type { Page } from './data'

export const Playtest = () => <span className="playtest">Playtest</span>

/** As a note and as paper cite it: "SRD page 12", "The Void: Summoner p.3". */
export const citePage = (page: Page, srd = 'SRD page ') =>
  typeof page === 'string' ? page : `${srd}${page}`
