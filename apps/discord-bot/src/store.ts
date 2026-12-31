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
export type Bound = { channelId: string; accountId: string; campaignId: string }

/** The same, as somebody who asks in the channel finds it. */
export type Binding = Bound & {
  /** The campaign's name. */
  name: string
  /** Whether they run it or have a seat in it. */
  theirs: boolean
  /** The character they play in it, by its id: known only where the channel has more than one of theirs. */
  character: string | null
}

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

/** A campaign whose X-Card somebody may press, by its live table here. */
export type StopTable = { id: string; name: string }

/** Whoever presses the X-Card or takes it down: their account here, and the Discord they did it from. */
export type StopPerson = { accountId: string; discordId: string; name: string | null }

/** What a press of the X-Card came to, as the site's own button is told (`StopPressed`). */
export type StopUp = StopTable & {
  /** The open screens show it since then; null if they don't. */
  at: number | null
  posted: boolean
  unconfirmed: boolean
  trying: boolean
  /** Its alert was still on its way when this was answered. */
  sending: boolean
  /** They run the campaign, so there is no GM to tell. */
  runs: boolean
}

export type StopAnswer =
  | { up: StopUp }
  /** More than one it could be, or another campaign's channel: nothing is up. */
  | { pick: StopTable[] }
  | { no: 'none' | 'not-yours' | 'failed' }

export interface BotStore {
  account(discordId: string): Promise<Account | null>
  /** The account's live characters, most recently saved first. */
  characters(accountId: string): Promise<Saved[]>
  /** The account's live campaigns, most recently saved first. */
  campaigns(accountId: string): Promise<Saved[]>
  campaign(accountId: string, id: string): Promise<Saved | null>
  saveCharacter(save: Save): Promise<boolean>
  saveCampaign(save: Save): Promise<boolean>
  /** The campaigns a channel is bound to, as `accountId` finds them. */
  bindings(channelId: string, accountId: string): Promise<Binding[]>
  /** Bind a channel, beside any other campaign it has; false when binding isn't set up on the site. */
  bind(bound: Bound & { guildId: string }): Promise<boolean>
  /** Let one campaign's channel go. */
  unbind(bound: Bound): Promise<void>
  /** The campaigns whose X-Card the account may press: those it runs or has a seat in. */
  stopTables(accountId: string): Promise<StopTable[]>
  /**
   * Press the X-Card of the campaign at `table`, or with none the one these
   * channels (a thread's, then its channel's) are bound to, or their only one; `pick` where it could be two. The answer comes within `within` milliseconds
   * once the screens show it, with the alert still on its way if it must.
   */
  pressStop(
    who: StopPerson,
    where: { table: string | null; channelIds: string[]; within: number }
  ): Promise<StopAnswer>
  /** Take down the pause that went up at `at`: false when it isn't theirs to. */
  liftStop(who: StopPerson, table: string, at: number): Promise<boolean>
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
