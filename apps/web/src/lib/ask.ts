import { type ConfirmOptions, confirmDialog } from 'kithtown/ui/confirm'
import { NAVIGATE } from './router'

/** A press this soon after the question opens is the second half of a double press. */
const DOUBLE_PRESS_MS = 500

/**
 * Asks before something that can't be undone, in the kit's dialog: nothing on the
 * page moves. On a phone the dialog's yes can open right under the finger, so the
 * second half of a double press is dropped and the question stays up. The keyboard's
 * presses (`detail` 0) always count.
 */
export function ask({
  first,
  ...options
}: ConfirmOptions & {
  /** Something to do before answering, under the question: its name and what it does. */
  first?: { label: string; does: () => void }
}): Promise<boolean> {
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
  if (first && question) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'lnk ask-first'
    button.textContent = first.label
    button.addEventListener('click', first.does)
    question.appendChild(button)
  }
  const leave = () => question?.remove()
  const moves = ['popstate', NAVIGATE]
  for (const type of moves) window.addEventListener(type, leave)
  return answer.finally(() => {
    for (const type of moves) window.removeEventListener(type, leave)
  })
}
