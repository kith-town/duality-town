/**
 * This bot's design for the kit relay's posts (`./relay.ts`). Pure, so it is
 * tested without workerd.
 */

import type { RelayDesign } from 'kithtown/bot/relay'
import { ACCENT, message } from './components'

/** The table's moments: one quiet line each (already printed by the kit), in the site's plum. */
export const design: RelayDesign = {
  events: ({ lines }) => {
    const { allowed_mentions: _, ...card } = message({
      accent: ACCENT.plum,
      blocks: [{ kind: 'text', content: lines.map((line) => `-# ${line}`).join('\n') }],
    })
    return card
  },
}
