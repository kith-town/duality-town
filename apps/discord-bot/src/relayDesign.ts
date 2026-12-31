/**
 * This bot's design for the kit relay's posts (`./relay.ts`). Pure, so it is
 * tested without workerd.
 */

import type { RelayDesign } from 'kithtown/bot/relay'
import { stopSignWords } from 'kithtown/bot/stop-sign'
import { ACCENT, asWritten, message } from './components'

/** The table's moments: one quiet line each (already printed by the kit), in the site's plum, under the campaign's name where its channel is another's too. */
export const design: RelayDesign = {
  // The kit's words, for what this site calls the X-Card; they never say who pressed it.
  stop: ({ game }) => {
    const words = stopSignWords(game, { xCard: true })
    const { allowed_mentions: _, ...card } = message({
      accent: ACCENT.fear,
      blocks: [{ kind: 'text', content: `## 🛑 ${words.title}\n${words.body}\n-# ${words.note}` }]
    })
    return card
  },
  events: ({ game, lines }) => {
    const { allowed_mentions: _, ...card } = message({
      accent: ACCENT.plum,
      blocks: [
        {
          kind: 'text',
          content: [...(game ? [`**${asWritten(game)}**`] : []), ...lines]
            .map(line => `-# ${line}`)
            .join('\n')
        }
      ]
    })
    return card
  }
}
