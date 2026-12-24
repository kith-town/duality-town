/**
 * What a reference list does once its script is here (pages/[...edition]/[collection]/index.astro):
 * the text filter and the chips, Table, Cards or Deck, and on a phone its tiers, folded.
 */
import { prepareSearch, rankSearch } from 'discord-bot/search'
import {
  type Active,
  type Facet,
  filterKey,
  holds,
  matches,
  phrasesOf,
  plain,
  readFilter,
  readQuery,
  singular,
  writeFilter
} from './listFilter'

const allOf = <T extends HTMLElement>(q: string, root: Document | HTMLElement = document) => [
  ...root.querySelectorAll<T>(q)
]
const slugOf = (el: HTMLElement) => el.dataset.slug ?? ''
/** How much of the top of the window a tier's heading keeps (styles/reference.css). */
const STUCK = 44

export function startList(): void {
  // Progressive enhancement: text filter plus chip groups. Within a group chips widen
  // (Bruiser or Solo); across groups they narrow (Tier 2 and Bruiser). Groups with no
  // visible rows hide, and so does their jump link.
  const input = document.querySelector<HTMLInputElement>('[data-filter]')
  const chips = allOf<HTMLButtonElement>('[data-facet-value]')
  const clears = allOf<HTMLButtonElement>('[data-clear]')
  const count = document.querySelector<HTMLElement>('[data-count]')
  const countToo = document.querySelector<HTMLElement>('[data-count-too]')
  const list = document.querySelector<HTMLElement>('.light-in')
  const listName = document.querySelector('h1')?.textContent?.trim().toLowerCase() ?? ''
  const chipKey = (chip: HTMLElement) =>
    chip.closest<HTMLElement>('[data-facet-key]')?.dataset.facetKey ?? ''

  const facets: Facet[] = allOf('[data-facet-key]').map(row => ({
    key: row.dataset.facetKey ?? '',
    label: row.querySelector('.facet-label')?.textContent?.trim() ?? '',
    values: allOf('[data-facet-value]', row).map(chip => ({
      value: chip.dataset.facetValue ?? '',
      label: chip.textContent?.trim() ?? ''
    }))
  }))
  const chipValues = new Map(facets.map(f => [f.key, new Set(f.values.map(v => v.value))]))
  const features = new Set(
    allOf('[data-f*="feature:"]').map(el => /feature:(\S+)/.exec(el.dataset.f ?? '')?.[1] ?? '')
  )
  const phrases = phrasesOf(facets, [listName, singular(listName)], features)
  // The filter is in the address, so a reload, a bookmark or a shared link keeps it.
  const start = readFilter(location.search, chipValues)
  const active: Active = start.active
  if (input && start.q) input.value = start.q

  const tokensOf = new WeakMap<HTMLElement, string[]>()
  const tokens = (el: HTMLElement) => {
    let t = tokensOf.get(el)
    if (!t) {
      t = (el.dataset.f ?? '').split(' ').filter(Boolean)
      tokensOf.set(el, t)
    }
    return t
  }

  // A table lays its columns out from the rows it shows, so filtering would slide them:
  // each list keeps the widths of its whole self until the filter is cleared, or the window
  // or the view changes.
  const tables = allOf<HTMLTableElement>('.view-rows table.list')
  function hold(filtering: boolean) {
    if (filtering && tables.some(table => table.style.tableLayout !== 'fixed')) showAll()
    for (const table of tables) {
      const heads = [...(table.tHead?.rows[0]?.cells ?? [])]
      if (filtering === (table.style.tableLayout === 'fixed')) continue
      const widths = filtering ? heads.map(th => th.getBoundingClientRect().width) : []
      if (filtering && !widths.some(Boolean)) continue
      heads.forEach((th, i) => {
        th.style.width = widths[i] ? `${widths[i]}px` : ''
      })
      table.style.tableLayout = filtering ? 'fixed' : ''
    }
  }
  /** Every row back, so a table is measured whole; `apply` hides what the filter leaves out. */
  function showAll() {
    for (const el of allOf('[data-name]')) el.hidden = false
    for (const g of allOf('[data-group]')) {
      g.hidden = false
      regroup(g)
    }
  }
  let width = window.innerWidth
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return
    width = window.innerWidth
    hold(false)
    apply()
  })
  /** A class's name spans its subclasses' rows: it moves to the first one left, over those left. */
  function regroup(group: HTMLElement) {
    const head = group.querySelector<HTMLTableCellElement>('th[scope="rowgroup"]')
    const rows = allOf('tr:not([hidden])', group)
    if (!head || !rows[0]) return
    rows[0].insertBefore(head, rows[0].firstChild)
    head.rowSpan = rows.length
  }

  // What a row says, in either view: an entry's table row can hold only an excerpt of what
  // its card says, so both are searched as one. Read once, when something is first typed.
  let texts: Map<string, string> | undefined
  function textOf(el: HTMLElement) {
    if (!texts) {
      texts = new Map()
      for (const row of allOf('[data-name]')) {
        const words = [row.dataset.name ?? '']
        const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) {
          // Every row says these: its labels and kicker, a card's licence line.
          if (
            walk.currentNode.parentElement?.closest(
              'dt, .rcard-kicker, .dcard-type, [data-label], .compat-mark'
            )
          )
            continue
          words.push(walk.currentNode.textContent ?? '')
        }
        const slug = slugOf(row)
        texts.set(slug, `${texts.get(slug) ?? ''} ${plain(words.join(' '))}`)
      }
    }
    return texts.get(slugOf(el)) ?? ''
  }

  /** The entries what is typed finds. With none, a slip in a name is forgiven. */
  function findTyped(rows: HTMLElement[], typed: string): Set<string> {
    const query = readQuery(typed, phrases)
    const found = new Set(
      rows.filter(el => holds(textOf(el), el.dataset.name ?? '', tokens(el), query)).map(slugOf)
    )
    if (found.size || !query.words.length) return found
    const like = rows.filter(el => matches(tokens(el), query.active))
    const names = prepareSearch(like, el => el.dataset.name ?? '')
    return new Set(rankSearch(names, query.words.join(' '), names.length).map(slugOf))
  }

  /** The filter goes into the address, and is kept for the visit for the entry pages' breadcrumb. */
  function remember() {
    const query = writeFilter(location.search, chipValues.keys(), { q: input?.value ?? '', active })
    if (query !== location.search)
      history.replaceState(history.state, '', `${location.pathname}${query}${location.hash}`)
    try {
      // Not `view`: Table or Cards is kept for the whole site, and may change on the way.
      const kept = new URLSearchParams(query)
      kept.delete('view')
      sessionStorage.setItem(filterKey(location.pathname), kept.size ? `?${kept}` : '')
    } catch {}
  }

  // On a phone weapons and armor are a tier at a time: the first, or the one a link opened the
  // page at, with the others folded under their headings. A filter opens every tier it finds
  // something in.
  const tiers = allOf('[data-tier]')
  const asked = tiers.find(tier => `#${tier.id}` === location.hash) ?? tiers[0]
  function fold(tier: HTMLElement, open: boolean) {
    tier.toggleAttribute('data-open', open)
    tier.querySelector('[data-tier-toggle]')?.setAttribute('aria-expanded', String(open))
  }
  for (const tier of tiers)
    tier.querySelector('[data-tier-toggle]')?.addEventListener('click', () => {
      fold(tier, !tier.hasAttribute('data-open'))
      // Its heading stays in view down a long tier: closed from there, it is where you are.
      if (tier.getBoundingClientRect().top < 0) tier.scrollIntoView({ behavior: 'instant' })
    })
  window.addEventListener('hashchange', () => {
    const tier = tiers.find(t => `#${t.id}` === location.hash)
    if (!tier || tier.hasAttribute('data-open')) return
    fold(tier, true)
    tier.scrollIntoView()
  })

  const pressedChips = () => [...active.values()].reduce((n, values) => n + values.size, 0)
  let last: string | undefined
  function apply() {
    const typed = (input?.value ?? '').trim()
    const pressed = pressedChips()
    const filtering = typed !== '' || pressed > 0
    hold(filtering)
    const rows = allOf('[data-name]')
    const said = typed ? findTyped(rows, typed) : undefined
    const found = new Set<string>()
    for (const el of rows) {
      el.hidden = !((!said || said.has(slugOf(el))) && matches(tokens(el), active))
      if (!el.hidden) found.add(slugOf(el))
    }
    for (const g of allOf('[data-group]')) {
      g.hidden = !g.querySelector('[data-name]:not([hidden])')
      regroup(g)
      if (g.id) {
        const link = document.querySelector<HTMLElement>(`.jumps a[href="#${g.id}"]`)
        if (link) link.hidden = g.hidden
      }
    }
    const filter = JSON.stringify([typed, [...active].map(([key, on]) => [key, [...on]])])
    if (filter !== last) for (const tier of tiers) fold(tier, filtering || tier === asked)
    last = filter
    const empty = document.querySelector<HTMLElement>('[data-empty]')
    if (empty) {
      const looked = [
        ...(typed ? [`“${typed}”`] : []),
        ...chips
          .filter(chip => active.get(chipKey(chip))?.has(chip.dataset.facetValue ?? ''))
          .map(sayChip)
      ]
      const words = empty.querySelector('[data-looked]')
      if (words) words.textContent = `Looking for ${looked.join(', ')}.`
      empty.hidden = found.size > 0
    }
    say(
      count,
      filtering ? `${found.size} of ${count?.dataset.count}` : `${count?.dataset.count} in the SRD`
    )
    say(
      countToo,
      filtering ? `${found.size} of ${count?.dataset.count}` : `${count?.dataset.count} ${listName}`
    )
    for (const clear of clears) if (!clear.closest('[data-empty]')) clear.hidden = !filtering
    if (filters) filters.textContent = pressed ? `Filters (${pressed})` : 'Filters'
  }
  function say(where: HTMLElement | null, what: string) {
    if (where && where.textContent !== what) where.textContent = what
  }
  /** A chip on its own: "Magic", "Tier 2". */
  function sayChip(chip: HTMLElement) {
    const name = chip.textContent?.trim() ?? ''
    const field = facets.find(f => f.key === chipKey(chip))?.label
    return /^\d+$/.test(name) ? `${field} ${name}` : name
  }
  /** The chips as `active` has them. */
  function press() {
    for (const chip of chips)
      chip.setAttribute(
        'aria-pressed',
        String(!!active.get(chipKey(chip))?.has(chip.dataset.facetValue ?? ''))
      )
  }
  /** The filter changed: what it finds now is read from its top, not from wherever the last ended. */
  function refilter() {
    press()
    apply()
    remember()
    if (list && list.getBoundingClientRect().top < 0)
      window.scrollBy({ top: list.getBoundingClientRect().top, behavior: 'instant' })
  }
  input?.addEventListener('input', refilter)
  for (const chip of chips) {
    const key = chipKey(chip)
    chip.addEventListener('click', () => {
      const v = chip.dataset.facetValue ?? ''
      const set = active.get(key) ?? new Set<string>()
      if (set.has(v)) set.delete(v)
      else set.add(v)
      active.set(key, set)
      refilter()
    })
  }
  for (const clear of clears)
    clear.addEventListener('click', () => {
      active.clear()
      if (input) input.value = ''
      refilter()
      // The button goes with the last filter. A phone's keyboard stays down.
      const next = filters?.checkVisibility() ? filters : input
      next?.focus({ preventScroll: true })
    })

  // A phone's chips wait behind a button that says how many are pressed.
  const filters = document.querySelector<HTMLButtonElement>('[data-filters]')
  filters?.addEventListener('click', () => {
    const open = filters.getAttribute('aria-expanded') !== 'true'
    filters.setAttribute('aria-expanded', String(open))
    document.querySelector('.facet-groups')?.toggleAttribute('data-open', open)
  })

  // Table or Cards on every list (domain cards add Deck), one choice for the whole
  // site, settable with ?view=. Base.astro sets <html data-list-view> before the
  // first paint; a list without Deck shows Deck as Cards. Deck lays the domain
  // cards out by level, so with a class picked it reads as that class's deck from
  // level 1 up. It is built from the Cards view on first use.
  const views = allOf<HTMLButtonElement>('[data-view]')
  const hasDeck = views.some(b => b.dataset.view === 'deck')
  function buildDeck() {
    const deck = document.querySelector<HTMLElement>('[data-deck]')
    if (!deck || deck.childElementCount) return
    const cards = allOf('.view-cards > [data-level]')
    for (let level = 1; level <= 10; level++) {
      const at = cards
        .filter(c => c.dataset.level === String(level))
        .sort((a, b) => (a.dataset.order ?? '').localeCompare(b.dataset.order ?? ''))
      if (!at.length) continue
      const section = document.createElement('section')
      section.dataset.group = ''
      section.id = `level-${level}`
      const head = document.createElement('h2')
      head.className = 'group-head'
      head.textContent = `Level ${level}`
      const grid = document.createElement('div')
      grid.className = 'card-grid'
      for (const c of at) grid.appendChild(c.cloneNode(true))
      section.appendChild(head)
      section.appendChild(grid)
      deck.appendChild(section)
    }
  }
  function setView(v: string, keep = false) {
    if (v === 'deck' && hasDeck) buildDeck()
    if (v === 'table') delete document.documentElement.dataset.listView
    else document.documentElement.dataset.listView = v
    const pressed = v === 'deck' && !hasDeck ? 'cards' : v
    for (const b of views) b.setAttribute('aria-pressed', String(b.dataset.view === pressed))
    if (keep) {
      // The pick wins over a link's `?view=` from here on.
      const params = new URLSearchParams(location.search)
      if (params.has('view')) {
        params.delete('view')
        const query = params.size ? `?${params}` : ''
        history.replaceState(history.state, '', `${location.pathname}${query}${location.hash}`)
      }
      try {
        localStorage.setItem('duality.listView', v)
      } catch {}
    }
    hold(false)
    apply()
  }
  /** The first entry in sight, once the list's top has gone by: a change of view keeps it there. */
  function reading() {
    if (!list || list.getBoundingClientRect().top >= 0) return
    const el = allOf('[data-slug]').find(
      row => row.checkVisibility() && row.getBoundingClientRect().bottom > STUCK
    )
    return el && { slug: slugOf(el), top: Math.max(STUCK, el.getBoundingClientRect().top) }
  }
  setView(document.documentElement.dataset.listView ?? 'table')
  press()
  remember()
  // What the filter hides was above the heading the address asks for: find it again.
  if ((pressedChips() > 0 || input?.value.trim() || asked !== tiers[0]) && location.hash)
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  for (const b of views)
    b.addEventListener('click', () => {
      const at = reading()
      setView(b.dataset.view ?? 'table', true)
      const same = at && allOf(`[data-slug="${at.slug}"]`).find(el => el.checkVisibility())
      if (same)
        window.scrollBy({
          top: same.getBoundingClientRect().top - at.top,
          behavior: 'instant'
        })
    })
}
