/**
 * A roll made on a sheet, which the site sends here for its campaign's rolls channel
 * (`apps/web/src/server/table/moments.ts`): the card it posts as, in the sheet's own words. Pure, so it is tested without workerd.
 */
import type { RelayMessage, RelayRoute } from 'kithtown/bot/relay'
import { isChannelId, relayAnswer } from 'kithtown/bot/relay'
import { type PostRollRequest, type RollSaid, rollSaid } from '../../web/src/table/protocol'
import { ACCENT, asWritten, FOOTER, message, title } from './components'

const TONE: Record<RollSaid['tone'], number> = {
  hope: ACCENT.hope,
  critical: ACCENT.gold,
  fear: ACCENT.fear,
  damage: ACCENT.plum
}

/** Words from a sheet, on one line and never as Markdown. */
const line = (text: string) => asWritten(text.replace(/\s+/g, ' ').trim())

/** The result, who rolled what, and the dice; and the campaign, where its channel is another's too. */
export function rollPost(
  roll: RollSaid,
  { game, byGm }: { game?: string | undefined; byGm?: boolean } = {}
): RelayMessage {
  const { allowed_mentions: _, ...card } = message({
    accent: TONE[roll.tone],
    blocks: [
      {
        kind: 'text',
        content: [
          title(line(roll.result), [
            ...(game ? [line(game)] : []),
            line(roll.who),
            line(roll.label),
            ...(byGm ? ['Rolled by the GM'] : [])
          ]),
          ...(roll.detail ? [line(roll.detail)] : [])
        ].join('\n')
      },
      FOOTER
    ]
  })
  return card
}

export const postRoll: RelayRoute = async (body, post) => {
  const { channelId, roll, game, byGm } = (body ?? {}) as Partial<PostRollRequest>
  const said = rollSaid(roll)
  if (!isChannelId(channelId) || !said)
    return relayAnswer({ ok: false, status: null, message: 'That roll cannot be posted.' }, 400)
  return relayAnswer(
    await post(
      channelId,
      rollPost(said, {
        game: typeof game === 'string' ? game : undefined,
        byGm: byGm === true
      })
    )
  )
}
