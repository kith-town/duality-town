import type { StDialog } from 'kithtown/ui/dialog'
import { Button } from 'kithtown/ui/react/button'
import { Dialog } from 'kithtown/ui/react/dialog'
import type { SearchResult } from 'kithtown/ui/react/search'
import { Search as StSearch } from 'kithtown/ui/react/search'
import { useEffect, useMemo, useRef, useState } from 'react'

type Row = [name: string, section: string, url: string]

/** Rank a row for a query: name prefix, then word prefix, then substring. */
function score(name: string, q: string): number {
  const n = name.toLowerCase()
  if (n === q) return 0
  if (n.startsWith(q)) return 1
  if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) return 2
  if (n.includes(q)) return 3
  return -1
}

/**
 * The ⌘K search: a button in the header that opens the kit's dialog and
 * search box over the whole SRD, in Duality Town's look (`.search-dialog`).
 */
export default function Search() {
  const dialog = useRef<StDialog | null>(null)
  const box = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [q, setQ] = useState('')
  const [failed, setFailed] = useState(false)
  // The shortcut as this keyboard names it; ⌘ until the browser says it is not a Mac.
  const [mac, setMac] = useState(true)
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), [])

  const show = () => {
    setOpen(true)
    if (!rows) {
      setFailed(false)
      fetch('/search.json')
        .then((r) => r.json())
        .then((d) => setRows(d as Row[]))
        .catch(() => setFailed(true))
    }
  }

  // Once the dialog is up, the field has focus, and the last query is
  // selected: typing replaces it.
  useEffect(() => {
    if (!open) return
    const el = dialog.current
    void el?.updateComplete.then(() => {
      box.current?.focus()
      box.current?.shadowRoot?.querySelector('input')?.select()
    })
  }, [open])

  // Escape leaves the search at once, even with suggestions showing (the
  // search box would only fold them first).
  useEffect(() => {
    const el = box.current
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dialog.current?.close('escape')
    }
    el?.addEventListener('keydown', onEscape)
    return () => el?.removeEventListener('keydown', onEscape)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const results = useMemo((): SearchResult[] => {
    const query = q.trim().toLowerCase()
    if (!rows || !query) return []
    return rows
      .map((r) => [score(r[0], query), r] as const)
      .filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1][0].localeCompare(b[1][0]))
      .slice(0, 30)
      .map(([, [label, kicker, href]]) => ({ id: href, label, kicker, href }))
  }, [rows, q])

  const empty = rows
    ? 'No matches'
    : failed
      ? 'Search could not load. Check your connection.'
      : 'Loading…'

  return (
    <>
      <Button native>
        <button type="button" className="search-button" onClick={show}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle
              cx="6.75"
              cy="6.75"
              r="4.75"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path d="m10.5 10.5 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span className="search-label">Search</span> <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
      </Button>
      <Dialog
        ref={(el) => {
          dialog.current = el as StDialog | null
        }}
        className="search-dialog"
        heading="Search"
        open={open}
        onStClose={() => setOpen(false)}
      >
        <div className="search-field">
          <StSearch
            ref={box}
            label="Search the SRD"
            placeholder="Search classes, cards, adversaries, rules…"
            autoactive
            results={results}
            emptyLabel={empty}
            onStSearch={(e) => setQ(e.detail.query)}
          />
          <Button native>
            <button
              type="button"
              className="search-close"
              onClick={() => dialog.current?.close('button')}
            >
              Close
            </button>
          </Button>
        </div>
      </Dialog>
    </>
  )
}
