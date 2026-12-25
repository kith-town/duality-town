import { type ConfirmOptions, confirmDialog } from 'kithtown/ui/confirm'
import { NAVIGATE } from './router'

/** A press this soon after the question opens is the second half of a double press. */
const DOUBLE_PRESS_MS = 500

/** Cancel as this site's other second buttons are: a tint, with no line round it. */
const LOOK = `st-button.safe::part(control) {
  border-color: transparent;
  background: color-mix(in srgb, var(--ink) 9%, transparent);
}`
function dress(question: Element | null) {
  if (!question?.shadowRoot) return
  const look = new CSSStyleSheet()
  look.replaceSync(LOOK)
  question.shadowRoot.adoptedStyleSheets.push(look)
}

/**
 * Asks before something that can't be undone, in the kit's dialog: nothing on the
 * page moves. On a phone the dialog's yes can open right under the finger, so the
 * second half of a double press is dropped and the question stays up. The keyboard's
 * presses (`detail` 0) always count.
 */
export function ask(options: ConfirmOptions): Promise<boolean> {
  const drop = (event: MouseEvent) => {
    if (event.detail === 0) return
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener('click', drop, true)
  setTimeout(() => window.removeEventListener('click', drop, true), DOUBLE_PRESS_MS)
  const answer = confirmDialog({ danger: true, ...options })
  // Leaving the page it was asked on (Back, on a phone) is a no.
  const question = document.body.lastElementChild
  dress(question)
  const leave = () => question?.remove()
  const moves = ['popstate', NAVIGATE]
  for (const type of moves) window.addEventListener(type, leave)
  return answer.finally(() => {
    for (const type of moves) window.removeEventListener(type, leave)
  })
}
