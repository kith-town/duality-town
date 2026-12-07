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

/** The ⌘K search: a button in the header that opens a dialog over the whole SRD. */
export default function Search() {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [failed, setFailed] = useState(false)
  // The shortcut as this keyboard names it; ⌘ until the browser says it is not a Mac.
  const [mac, setMac] = useState(true)
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), [])
  const list = useRef<HTMLUListElement>(null)

  const open = () => {
    dialog.current?.showModal()
    input.current?.focus()
    // The last query is still there: typing replaces it.
    input.current?.select()
    if (!rows) {
      setFailed(false)
      fetch('/search.json')
        .then((r) => r.json())
        .then((d) => setRows(d as Row[]))
        .catch(() => setFailed(true))
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const hits = useMemo(() => {
    const query = q.trim().toLowerCase()
    if (!rows || !query) return []
    return rows
      .map((r) => [score(r[0], query), r] as const)
      .filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1][0].localeCompare(b[1][0]))
      .slice(0, 30)
      .map(([, r]) => r)
  }, [rows, q])

  // Arrowing past the fold brings the active row with it.
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const query = q.trim()
  const go = (r: Row | undefined) => {
    if (r) window.location.href = r[2]
  }

  return (
    <>
      <button type="button" className="search-button" onClick={open}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <circle cx="6.75" cy="6.75" r="4.75" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m10.5 10.5 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className="search-label">Search</span> <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <dialog
        ref={dialog}
        className="search-dialog"
        aria-label="Search"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, hits.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && e.target === input.current) go(hits[active])
        }}
      >
        <div className="search-field">
          <input
            ref={input}
            type="search"
            placeholder="Search classes, cards, adversaries, rules…"
            aria-label="Search the SRD"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setActive(0)
            }}
          />
          <button type="button" className="search-close" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        <ul ref={list}>
          {hits.map((r, i) => (
            <li key={r[2]} className={i === active ? 'active' : undefined}>
              <a href={r[2]}>
                <span>{r[0]}</span>
                <small>{r[1]}</small>
              </a>
            </li>
          ))}
          {rows && query && hits.length === 0 && <li className="empty">No matches</li>}
          {!rows && query && (
            <li className="empty">
              {failed ? 'Search could not load. Check your connection.' : 'Loading…'}
            </li>
          )}
        </ul>
      </dialog>
    </>
  )
}
