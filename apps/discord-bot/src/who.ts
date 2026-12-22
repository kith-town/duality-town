import type { APIInteraction } from 'discord-api-types/v10'
import { asWritten } from './components'

/** The Discord account behind an interaction. */
export const userOf = (i: APIInteraction) => i.member?.user ?? i.user

/** The name to call them by, as they wrote it: a nickname is a player's text. */
export const whoOf = (i: APIInteraction) => {
  const u = userOf(i)
  const name = i.member?.nick ?? u?.global_name ?? u?.username
  return name ? asWritten(name) : null
}
