/**
 * On a phone, the header comes back when the reader scrolls up, so search is never a long
 * swipe away on a long rule. It goes again on the way down, and stays out of the way of a
 * jump to a heading, which it would cover. The CSS (layouts/Base.astro) keeps it in the flow
 * everywhere else.
 */
const NUDGE = 8

export function startHeaderReturn(): void {
  const header = document.querySelector<HTMLElement>('.site-header.returns')
  if (!header) return
  let last = window.scrollY
  let jumping = 0
  const away = (yes: boolean) => header.toggleAttribute('data-away', yes)
  const past = () => window.scrollY > header.offsetHeight
  const landed = () => {
    window.clearTimeout(jumping)
    jumping = 0
    last = window.scrollY
  }
  const jump = () => {
    window.clearTimeout(jumping)
    jumping = window.setTimeout(landed, 2000)
  }
  // A page opened at a heading, or part way down, starts with the header out of its way.
  if (location.hash || past()) {
    away(past())
    jump()
  }
  document.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (!link?.hash || link.pathname !== location.pathname) return
    jump()
  })
  // Tab into the header brings it back. Not any focus: a closed search dialog hands its own back.
  let tab = false
  document.addEventListener('keydown', event => {
    tab = event.key === 'Tab'
  })
  header.addEventListener('focusin', () => tab && away(false))
  // A search result's heading, and Back or Forward to one, move the page with no link pressed.
  window.addEventListener('popstate', jump)
  window.addEventListener('hashchange', jump)
  document.addEventListener('scrollend', () => jumping && landed())
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY
      if (!past()) away(false)
      else if (jumping) away(true)
      else if (Math.abs(y - last) >= NUDGE) away(y > last)
      if (jumping || Math.abs(y - last) >= NUDGE) last = y
    },
    { passive: true }
  )
}
