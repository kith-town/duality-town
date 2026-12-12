/**
 * Duality Town's game, as the SRD.town kit reads it (`@srdtown/core`'s `defineGame`): the books
 * the data cites, its SRD editions and the licence it is published under. Built from `EDITION`
 * and `LICENSE` (`./edition.ts`), so there is one record of each. Only the current edition is
 * listed: when one is frozen in `data/editions/`, add it here (oldest first) with its book.
 */
import { defineGame, type GameConfig } from '@srdtown/core'
import { EDITION, LICENSE } from './edition'

export const GAME: GameConfig = defineGame({
  id: 'daggerheart',
  name: 'Daggerheart',
  site: 'https://duality.town',
  books: {
    [EDITION.book]: {
      title: 'System Reference Document',
      edition: EDITION.version,
      // The page count of the PDF `EDITION.pdf.sha256` names (dh-rules `manifest.json`): a new
      // PDF needs a new count here. Not in `EDITION` itself, which the dataset API serves whole.
      pages: 224,
      url: EDITION.pdf.url,
    },
  },
  editions: [
    {
      version: EDITION.version,
      books: [EDITION.book],
      date: EDITION.date,
      errata: EDITION.errata,
    },
  ],
  licence: {
    name: LICENSE.name,
    url: LICENSE.url,
    attribution: LICENSE.attribution,
    notices: [LICENSE.modifications],
    text: 'verbatim',
    // The site's own policy (it is free, with no paid features), not a limit of the licence.
    commercial: false,
    excluded: [],
  },
  rules: { repo: 'jrvs-works/dh-rules', extracted: 'extracted' },
})
