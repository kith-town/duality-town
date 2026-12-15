/**
 * `/llms.txt` (llmstxt.org), laid out by `kithtown/api` and written by `kithtown/astro`: what the
 * site is, its licence, and where the data is. Only the site's own words and SRD facts.
 */

import { COLLECTIONS, type CollectionName, EDITION, LICENSE } from 'daggerheart-reference'
import { GAME } from 'daggerheart-reference/game'
import type { LlmsTxt } from 'kithtown/api'

const site = GAME.site
const latest = `${site}/api/v1/latest`

export const llms: LlmsTxt = {
  title: 'Duality.town',
  summary: `An unofficial, Daggerheart™ Compatible rules reference built on the ${EDITION.book}. Terms at Daggerheart.com.`,
  text: [`The content is Public Game Content under the ${LICENSE.name}. ${LICENSE.attribution}`],
  sections: [
    {
      heading: 'Dataset API',
      text: 'Every SRD collection as static JSON, the same data the site renders, with a JSON Schema for each. CORS is open. Within v1 and one SRD version a change only adds.',
      links: [
        { title: 'API documentation', url: `${site}/api/` },
        { title: 'SRD versions served', url: `${site}/api/v1/index.json` },
        {
          title: 'Manifest',
          url: `${latest}/index.json`,
          note: "each collection's count, the sha256 of its items and its URLs",
        },
        {
          title: 'Character schema',
          url: `${site}/api/v1/character.schema.json`,
          note: 'one character as the Builder exports it',
        },
      ],
    },
    {
      heading: 'Collections',
      links: (Object.keys(COLLECTIONS) as CollectionName[]).map((name) => ({
        title: name,
        url: `${latest}/${name}.json`,
      })),
    },
    {
      heading: 'Pages',
      links: [
        { title: 'About', url: `${site}/about/` },
        { title: 'License', url: `${site}/license/` },
      ],
    },
  ],
}
