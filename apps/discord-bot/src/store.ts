/**
 * What the bot asks duality.town for. The bot holds no database: its Worker
 * reaches the site's `BotGateway` over a service binding (`SITE` in
 * `cloudflare.config.ts`), and the site answers from its own D1
 * (apps/web/src/server/botStore.ts), as salvageunion.io's bot asks its site.
 *
 * The site keeps the data; the rules stay here (play.ts), so a roll from
 * Discord marks the sheet exactly as the Builder does. Every write names the
 * `updated_at` it read, and the site refuses it if the row changed since, so a
 * write from Discord never undoes an edit it didn't see.
 */
import { reportError } from 'kithtown/worker/errors'
import type { FeedbackKind, FeedbackRefusal } from 'kithtown/worker/feedback'

/** The account sign-in made for a Discord user. */
export type Account = { accountId: string; name: string | null }

/** A saved character or campaign: the app's own JSON, and its row's `updated_at`. */
export type Saved = { id: string; body: string; updatedAt: number }

/** A channel bound to a campaign, so the table's rolls give its GM Fear. */
export type Binding = { channelId: string; accountId: string; campaignId: string }

/** A note from `/duality feedback`, for the site's feedback desk. */
export type BotFeedback = { sender: string; kind: FeedbackKind; text: string }

/** A write that names the `updated_at` it read: true when it landed. */
export type Save = {
  accountId: string
  id: string
  body: string
  updatedAt: number
  /** The `updated_at` the bot read: the write is refused if the row moved on. */
  ifAt: number
}

export interface BotStore {
  account(discordId: string): Promise<Account | null>
  /** The account's live characters, most recently saved first. */
  characters(accountId: string): Promise<Saved[]>
  /** The account's live campaigns, most recently saved first. */
  campaigns(accountId: string): Promise<Saved[]>
  campaign(accountId: string, id: string): Promise<Saved | null>
  saveCharacter(save: Save): Promise<boolean>
  saveCampaign(save: Save): Promise<boolean>
  /** The campaign a channel is bound to, or null. */
  binding(channelId: string): Promise<Binding | null>
  /** Bind a channel (rebinding it if bound); false when binding isn't set up on the site. */
  bind(binding: Binding & { guildId: string }): Promise<boolean>
  unbind(channelId: string): Promise<void>
  /** A note into the feedback desk: null when it is in, else why not. */
  feedback(note: BotFeedback): Promise<FeedbackRefusal | null>
}

/**
 * The line for a campaign that failed after the sheet was marked. It is said in
 * the reply, never thrown: an error would have the player roll or rest twice.
 */
export function noFear(error: unknown): string {
  reportError(error, { evt: 'error', name: 'campaign fear' })
  return 'Your sheet is saved, but the campaign couldn’t be reached: check its Fear.'
}
