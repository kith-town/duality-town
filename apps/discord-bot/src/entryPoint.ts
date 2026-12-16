import { ApplicationCommandType, EntryPointCommandHandlerType } from 'discord-api-types/v10'

/**
 * The app's Entry Point command: what Discord's Activity launcher runs to open
 * Campaigns as an Activity. Discord launches it itself (`DiscordLaunchActivity`),
 * so it never reaches the Worker. `register.ts` sends it beside `COMMANDS`,
 * because once Activities are on Discord refuses a bulk overwrite that leaves it
 * out. It is not in `COMMANDS`, so the /bot/ page does not list it.
 */
export const entryPointCommand = {
  name: 'launch',
  description: 'Open Campaigns, the Duality.town Activity',
  type: ApplicationCommandType.PrimaryEntryPoint,
  handler: EntryPointCommandHandlerType.DiscordLaunchActivity,
} as const
