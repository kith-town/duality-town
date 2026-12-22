/** An unsent note to the site (`pages/feedback.astro`), kept in its tab until it is sent. */
export const FEEDBACK_DRAFT = 'duality.feedback'

/** Its writer signed out or deleted their account: the note goes, on the page too. */
export function dropFeedbackDraft(): void {
  try {
    sessionStorage.removeItem(FEEDBACK_DRAFT)
  } catch {
    // Storage is off: nothing was kept.
  }
  document.querySelector<HTMLFormElement>('[data-feedback]')?.reset()
}
