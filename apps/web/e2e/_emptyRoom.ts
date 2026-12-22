import type { Page } from '@playwright/test'

/** The most room a scrolling page may leave between its last content and the footer, in px. */
const ALLOWED = 160

/** The foot any page has: main's own padding and its last line's margin, in px. */
const FOOT = 48

/**
 * Finds a page that scrolls past nothing: more than `ALLOWED` px between the last
 * text, control or picture drawn in `main` and the top of the footer, or less than
 * that when the page would fit the screen without it.
 *
 * It stands in for the kit's own reading of `main` (`needlessScroll`, kithtown 2.29),
 * which takes a last paragraph's margin for empty room and a tall empty box for
 * content. Drop it once the kit measures this way.
 */
export async function emptyRoom(page: Page): Promise<string[]> {
  const { over, room } = await page.evaluate(() => {
    scrollTo(0, 0)
    const main = document.querySelector('main')
    const footer = [...document.querySelectorAll('footer, st-footer')]
      .filter(f => !f.closest('main, article, section, aside'))
      .at(-1)
    if (!main || !footer) throw new Error('the page has no main or no footer')
    let last = main.getBoundingClientRect().top
    const draw = (el: Element, boxes: Iterable<DOMRect>) => {
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return
      // What a scroller or a clipped box holds is drawn no lower than that box ends.
      let floor = Number.POSITIVE_INFINITY
      for (let up: Element | null = el; up && up !== main; up = up.parentElement)
        if (getComputedStyle(up).overflowY !== 'visible' && up.getClientRects().length > 0)
          floor = Math.min(floor, up.getBoundingClientRect().bottom)
      for (const box of boxes)
        if (box.width > 0 && box.height > 0) last = Math.max(last, Math.min(box.bottom, floor))
    }
    const nodes = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    while (nodes.nextNode()) {
      const node = nodes.currentNode
      if (node instanceof Element) {
        // A kit element with no children draws in its shadow; one that wraps the page is a box.
        const drawn = node.shadowRoot !== null && node.childElementCount === 0
        if (drawn || node.matches('img, svg, canvas, video, button, input, select, textarea'))
          draw(node, node.getClientRects())
      } else if (node.parentElement && node.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        draw(node.parentElement, range.getClientRects())
      }
    }
    return {
      over: document.documentElement.scrollHeight - innerHeight,
      room: footer.getBoundingClientRect().top - last
    }
  })
  return over > 1 && (room > ALLOWED || over < room - FOOT)
    ? [`the page scrolls ${over}px with ${Math.round(room)}px of nothing above the footer`]
    : []
}
