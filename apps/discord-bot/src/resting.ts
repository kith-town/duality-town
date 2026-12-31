/** Rests on the sheet from Discord, and the Fear they give the GM. */
import { roll } from '@randsum/roller'
import {
  type Choice,
  type MoveId,
  moveName,
  type Rest,
  restSheet,
  takeRest
} from '../../web/src/builder/rests'
import type { Account } from './account'
import { type Card, die, FOOTER } from './components'
import {
  campaignHere,
  characterOf,
  fearLine,
  gainFear,
  isRefusal,
  noCharacter,
  playCard,
  type Refusal,
  refuse,
  STALE,
  savePlay,
  type Where
} from './play'
import { type BotStore, noFear } from './store'

/** The moves the bot offers; Martial Preparation needs the party, which the bot does not see. */
export const MOVE_IDS: Exclude<MoveId, 'martial' | 'tribute' | 'shape' | 'skin'>[] = [
  'wounds',
  'stress',
  'armor',
  'prepare',
  'project'
]

/** The GM's Fear from a rest (SRD 2.0 p.52): 1d4, plus the party's size on a long rest. */
function restFear(rest: Rest, partySize: number): { n: number; why: string } {
  const d4 = roll('1d4').total
  return rest === 'short'
    ? { n: d4, why: `1d4 ${die(d4)}` }
    : { n: d4 + partySize, why: `1d4 ${die(d4)} + ${partySize} PCs` }
}

export async function rest(
  store: BotStore,
  account: Account,
  pick: string | null,
  asked: Rest,
  moves: MoveId[],
  where: Where
): Promise<Card | Refusal> {
  const loaded = await characterOf(store, account.accountId, pick)
  if (!loaded) return noCharacter(pick)
  const { c, d } = loaded
  const mustBeLong = asked === 'short' && (c.play.shortRests ?? 0) >= 3
  const kind: Rest = mustBeLong ? 'long' : asked
  const choices: Choice[] = moves
    .filter(m => kind === 'long' || m !== 'project')
    .map(move => ({ move }))
  if (choices.length < moves.length)
    return refuse('Not on a short rest', 'Work on a Project is a long-rest move.')
  const binding = await campaignHere(store, account.accountId, c.id, where)
  if (isRefusal(binding)) return binding
  const rolled = takeRest(c.play, restSheet(c, d, kind), kind, choices, () => roll('1d4').total)
  const saved = await savePlay(store, account.accountId, loaded, rolled.patch)
  if (!saved) return STALE

  let gm =
    kind === 'short'
      ? '-# The GM gains 1d4 Fear.'
      : '-# The GM gains 1d4 + the number of PCs in Fear, and can advance a long-term countdown.'
  if (binding)
    try {
      const row = await store.campaign(binding.accountId, binding.campaignId)
      const body = row ? (JSON.parse(row.body) as { party?: unknown[] }) : null
      const party = Math.max(1, Array.isArray(body?.party) ? body.party.length : 1)
      const f = restFear(kind, party)
      const gain = await gainFear(store, binding, f.n)
      gm = gain
        ? `${fearLine(gain)} (${f.why})`
        : 'The bound campaign is gone: `/duality unbind` here.'
    } catch (error) {
      gm = `${noFear(error)}\n${gm}`
    }
  const lines = [
    ...(mustBeLong ? ['Three short rests in a row: this one is a long rest.'] : []),
    ...(choices.length ? [] : ['No downtime moves taken.']),
    ...rolled.lines
  ]
  return playCard(
    saved,
    c.name,
    `${kind === 'long' ? 'Long' : 'Short'} rest${choices.length ? `: ${choices.map(x => moveName(x.move, kind)).join(' and ')}` : ''}`,
    lines.map(l => `- ${l}`),
    [{ kind: 'text', content: gm }, FOOTER]
  )
}
