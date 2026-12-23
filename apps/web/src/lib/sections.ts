/**
 * Rules pages: a link beside every section heading, and the contents, which
 * mark the section being read. Enhancement only: without it the headings keep
 * their ids and the contents still link to them.
 */

/** Give each heading with an id a "#" link; pressing it copies the section's address too. */
function addPermalinks(root: HTMLElement, status: HTMLElement) {
  for (const heading of root.querySelectorAll<HTMLElement>('.md :is(h2, h3, h4)[id]')) {
    if (heading.querySelector('.permalink')) continue
    const link = document.createElement('a')
    link.className = 'permalink'
    link.href = `#${heading.id}`
    link.setAttribute('aria-label', `Link to ${heading.textContent?.trim() ?? 'this section'}`)
    link.textContent = '#'
    link.addEventListener('click', () => {
      // The hash still changes, so the heading is the page's target; the copy is extra.
      const url = new URL(link.href, location.href).href
      navigator.clipboard?.writeText(url).then(
        () => {
          link.dataset.copied = ''
          status.textContent = 'Link copied'
          setTimeout(() => {
            delete link.dataset.copied
            status.textContent = ''
          }, 1600)
        },
        () => {}
      )
    })
    heading.appendChild(link)
  }
}

/** Mark the contents entry of the section at the top of the window. */
function trackContents(toc: HTMLElement) {
  const links = new Map<string, HTMLAnchorElement>()
  for (const a of toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    links.set(decodeURIComponent(a.hash.slice(1)), a)
  }
  const headings = [...links.keys()]
    .map(id => document.getElementById(id))
    .filter((h): h is HTMLElement => h !== null)
  if (headings.length === 0) return

  let current: HTMLAnchorElement | undefined
  const update = () => {
    // The last heading above a line a quarter of the way down the window.
    const line = window.innerHeight * 0.25
    let here: HTMLElement | undefined
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= line) here = h
      else break
    }
    const next = here ? links.get(here.id) : undefined
    if (next === current) return
    current?.removeAttribute('aria-current')
    next?.setAttribute('aria-current', 'location')
    current = next
    // A long list scrolls in its half: keep the marked entry in sight, without moving the page.
    if (next && toc.scrollHeight > toc.clientHeight) {
      const at = next.getBoundingClientRect()
      const box = toc.getBoundingClientRect()
      if (at.top < box.top || at.bottom > box.bottom) {
        toc.scrollTop += at.top - box.top - box.height / 2
      }
    }
  }
  let queued = false
  window.addEventListener(
    'scroll',
    () => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        update()
      })
    },
    { passive: true }
  )
  window.addEventListener('resize', update)
  update()
}

/** Wide, the contents stay open beside the text; narrow, they start folded above it. */
export function foldContents(toc: HTMLDetailsElement) {
  const wide = matchMedia('(min-width: 60.01rem)')
  const fit = () => {
    toc.open = wide.matches
  }
  fit()
  wide.addEventListener('change', fit)
  toc.querySelector('summary')?.addEventListener('click', e => {
    if (wide.matches) e.preventDefault()
  })
}

export function startSections() {
  const body = document.querySelector<HTMLElement>('.rules-body')
  if (!body) return
  const status = document.createElement('p')
  status.className = 'sr-only'
  status.setAttribute('role', 'status')
  // At the page's top, not after its end, where it would lengthen the page.
  status.style.top = '0'
  document.body.appendChild(status)
  addPermalinks(body, status)
  const toc = document.querySelector<HTMLDetailsElement>('.toc-box')
  if (!toc) return
  foldContents(toc)
  trackContents(toc)
}
