/**
 * How a sheet, a campaign and an encounter open on a phone: whose or what it is, then the tabs, then
 * its numbers in one row. The tabs and the row stay at the top of the window (phone.css).
 */
import { makeRoom } from 'kithtown/ui/stuck'
import { type MouseEvent, type ReactNode, useEffect, useRef } from 'react'
import { viewDrawn } from '../lib/router'

/** Where the halves stack. Paper is as narrow, and has both. */
export const PHONE = 'screen and (max-width: 60rem)'

export type PhoneTab = { key: string; href: string; here: boolean; children: ReactNode }

/** What the keyboard reaches scrolls clear of what is stuck over it. */
function useRoom<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => (ref.current ? makeRoom(ref.current, 'top') : undefined), [])
  return ref
}

export function PhoneTop({
  back,
  name,
  after,
  label,
  tabs,
  className = '',
  over = false,
  children
}: {
  back?: { href: string; label: string } | null | undefined
  /** Its heading, and a line under it. */
  name: ReactNode
  /** At the end of the name's line: the level, the artwork. */
  after?: ReactNode
  /** What the tabs are of, for a screen reader. */
  label: string
  tabs: PhoneTab[]
  className?: string
  /** The row comes over the page instead of taking a line of it. */
  over?: boolean
  /** The row of numbers. */
  children: ReactNode
}) {
  const who = useRef<HTMLElement>(null)
  const row = useRoom<HTMLElement>()
  /** A page opened from the stuck tabs opens at its start. */
  const toStart = (e: MouseEvent) => {
    // To a new tab or window: this page stays where it is.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    requestAnimationFrame(async () => {
      await viewDrawn()
      const start = (who.current?.getBoundingClientRect().bottom ?? 0) + window.scrollY
      if (window.scrollY > start) window.scrollTo({ top: start, behavior: 'instant' })
    })
  }
  return (
    <>
      <header className="ph ph-who" ref={who}>
        {back && (
          <a className="ph-back" href={back.href}>
            <span aria-hidden="true">‹</span>
            <span className="sr-only">Back to {back.label}</span>
          </a>
        )}
        <div className="ph-name">{name}</div>
        {after}
      </header>
      <nav className={`ph ph-tabs sheet-tabs ${className}`.trim()} aria-label={label} ref={row}>
        {tabs.map(t => (
          <a key={t.key} href={t.href} aria-current={t.here ? 'page' : undefined} onClick={toStart}>
            {t.children}
          </a>
        ))}
      </nav>
      <div className={over ? 'ph ph-bar over' : 'ph ph-bar'}>{children}</div>
    </>
  )
}

/** What stands in the row: its numbers, and under them what one of those opens. */
export function PhoneRow({ children }: { children: ReactNode }) {
  return <div ref={useRoom<HTMLDivElement>()}>{children}</div>
}
