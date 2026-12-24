import type { StDialog } from 'kithtown/ui/dialog'
import { Button } from 'kithtown/ui/react/button'
import { Dialog } from 'kithtown/ui/react/dialog'
import type { SearchResult } from 'kithtown/ui/react/search'
import { Search as StSearch } from 'kithtown/ui/react/search'
import { useEffect, useMemo, useRef, useState } from 'react'
import { prepareSearchRows, rankSearchRows, type SearchEntry, type SearchRow } from '../lib/search'

/**
 * The ⌘K search: a button in the header that opens the kit's dialog and
 * search box over the whole SRD, in Duality Town's look (`.search-dialog`).
 */
export default function Search() {
  const dialog = useRef<StDialog | null>(null)
  const box = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<SearchEntry[] | null>(null)
  const [q, setQ] = useState('')
  const [failed, setFailed] = useState(false)
  // The shortcut as this keyboard names it; ⌘ until the browser says it is not a Mac.
  const [mac, setMac] = useState(true)
  // On a phone the longer hint runs off the end of the field.
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform))
    setNarrow(matchMedia('(max-width: 40rem)').matches)
  }, [])

  const show = () => {
    setOpen(true)
    if (!rows) {
      setFailed(false)
      fetch('/search.json')
        .then(r => r.json())
        .then(d => setRows(prepareSearchRows(d as SearchRow[])))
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
      if (e.key !== 'Escape') return
      e.preventDefault()
      dialog.current?.close('escape')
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
    if (!rows) return []
    return rankSearchRows(rows, q).map(([label, kicker, href]) => ({
      id: href,
      label,
      kicker,
      href
    }))
  }, [rows, q])

  const empty = rows
    ? `Nothing found for “${q.trim()}”. Check the spelling.`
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
        ref={el => {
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
            placeholder={narrow ? 'Search the SRD' : 'Search classes, cards, adversaries, rules…'}
            autoactive
            results={results}
            emptyLabel={empty}
            onStSearch={e => setQ(e.detail.query)}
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
          {rows && q.trim() !== '' && results.length === 0 && (
            <p className="search-more">
              {/* Pressing it keeps the field focused: the list above would fold and move it away. */}
              <a href="/rules/" onMouseDown={e => e.preventDefault()}>
                Browse all rules
              </a>
            </p>
          )}
        </div>
      </Dialog>
    </>
  )
}
