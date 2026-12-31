/** The options more than one of `/duality`'s commands takes (`./commands.ts`). */

import {
  type APIApplicationCommandBasicOption,
  ApplicationCommandOptionType as S
} from 'discord-api-types/v10'
import { MOVE_IDS } from './resting'

/** The character a sheet command plays; without it, the one saved most recently. */
export const characterOption = {
  type: S.String,
  name: 'character',
  description: 'Which of your characters (default: the one you saved last)',
  autocomplete: true
} as const

/** Which of a shared channel's campaigns; not needed where it has one, or the character plays in one. */
export const campaignOption = {
  type: S.String,
  name: 'campaign',
  description: 'Which campaign, if this channel has more than one',
  autocomplete: true
} as const
/** The commands it goes with, which list the channel's own campaigns. */
export const IN_CHANNEL = new Set(['trait', 'attack', 'rest', 'unbind'])

export const TRAIT_CHOICES = [
  ...['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'].map(t => ({
    name: t.charAt(0).toUpperCase() + t.slice(1),
    value: t
  })),
  { name: 'Spellcast', value: 'spellcast' }
]

export const withOption: APIApplicationCommandBasicOption = {
  type: S.String,
  name: 'with',
  description: 'Advantage adds a d6, disadvantage subtracts one',
  choices: [
    { name: 'Advantage', value: 'advantage' },
    { name: 'Disadvantage', value: 'disadvantage' }
  ]
}

export const difficultyOption = {
  type: S.Integer,
  name: 'difficulty',
  description: 'Say whether it succeeds',
  min_value: 1,
  max_value: 40
} as const

export const experienceOption = {
  type: S.String,
  name: 'experience',
  description: 'Spend a Hope to add an Experience',
  autocomplete: true
} as const

export const MOVE_CHOICES = MOVE_IDS.map(id => ({
  name: {
    wounds: 'Tend to Wounds',
    stress: 'Clear Stress',
    armor: 'Repair Armor',
    prepare: 'Prepare',
    project: 'Work on a Project (long rest)'
  }[id],
  value: id
}))

export const privateOption = {
  type: S.Boolean,
  name: 'private',
  description: 'Only you see it, with a button to post it to the channel'
} as const
