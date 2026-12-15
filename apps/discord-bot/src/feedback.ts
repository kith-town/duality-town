/**
 * Duality.town's feedback desk: the site's "Suggest or report" and
 * `/duality feedback` hold a note in the shared database, then the hourly
 * cron (the web Worker's `scheduled`) files it as a labelled issue on the
 * public duality-town repository, with no name on it. The desk is the kit's
 * (`kithtown/worker/feedback`); these are Duality.town's settings and words.
 */
import type { FeedbackKind, FeedbackRefusal } from 'kithtown/worker/feedback'
import { feedbackDesk } from 'kithtown/worker/feedback'

export type { FeedbackKind, FeedbackRefusal }

/** Where a note came from: the site's form, or `/duality feedback`. */
export type FeedbackSource = 'site' | 'bot'

/** Where the issues go. Public: the form and the command say so. */
export const FEEDBACK_REPO = 'kith-town/duality-town'

/** The note's length bounds, in characters, and how many one sender may send in a day. */
export const FEEDBACK_MIN = 10
export const FEEDBACK_MAX = 2000
export const FEEDBACK_DAILY_LIMIT = 5

/** What the sender is told once a note is in. */
export const FEEDBACK_THANKS = 'Thank you! Your note is on its way.'

/** Why a note was refused, worded for the sender. */
export const FEEDBACK_REFUSAL: Readonly<Record<FeedbackRefusal, string>> = {
  short: `Say a little more: at least ${FEEDBACK_MIN} characters.`,
  long: `That is over ${FEEDBACK_MAX} characters. Trim it a little.`,
  limit: `That is ${FEEDBACK_DAILY_LIMIT} notes today. Thank you! Send more tomorrow.`,
}

/** Each source's "Sent from …" words on the issue. */
export const FEEDBACK_SOURCES: Readonly<Record<FeedbackSource, string>> = {
  site: 'the site’s Suggest or report',
  bot: 'the Discord bot (/duality feedback)',
}

/** The desk: accept a note, sweep waiting notes into issues, drop a leaving account's notes. */
export const feedback = feedbackDesk({
  repo: FEEDBACK_REPO,
  userAgent: 'duality.town feedback',
  sources: FEEDBACK_SOURCES,
  min: FEEDBACK_MIN,
  max: FEEDBACK_MAX,
  dailyLimit: FEEDBACK_DAILY_LIMIT,
})

/** A kind as sent: anything but a report is a suggestion. */
export const feedbackKind = (raw: unknown): FeedbackKind =>
  raw === 'report' ? 'report' : 'suggestion'
