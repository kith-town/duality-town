/** Says a line to a screen reader, once: what opened where nothing took the focus. */
let line: HTMLElement | null = null

export function say(text: string) {
  if (!line?.isConnected) {
    line = document.createElement('div')
    line.className = 'sr-only'
    line.setAttribute('role', 'status')
    document.body.appendChild(line)
  }
  const at = line
  // Emptied first, so the same words twice are said twice; filled later, once the line is known.
  at.textContent = ''
  setTimeout(() => {
    at.textContent = text
  }, 60)
}
