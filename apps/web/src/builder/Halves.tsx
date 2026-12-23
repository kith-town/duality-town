/**
 * A page of the Builder in the site's two halves (styles/halves.css): what it is of, and what you
 * set on it, on the dark one; what you read or do on the light one. A page with no script of its
 * own has them from Base.astro and Side.astro.
 */
import type { ReactNode } from 'react'
import { useTall } from './useTall'

export function Halves({
  className = '',
  side,
  children
}: {
  className?: string
  /** What the dark half holds. */
  side: ReactNode
  children: ReactNode
}) {
  const stay = useTall<HTMLDivElement>()
  return (
    <div className={`halves ${className}`.trim()}>
      <div className="half-dark">
        <div className="stay" ref={stay}>
          {side}
        </div>
      </div>
      <div className="half-light">{children}</div>
    </div>
  )
}

/** How a dark half opens: the way back, the page's name, and a line or two on what it is. */
export function PageName({
  back,
  title,
  children
}: {
  back?: { href: string; label: string }
  title: string
  children?: ReactNode
}) {
  return (
    <header className="is-of">
      {back && (
        <nav className="crumbs" aria-label="Back">
          <a href={back.href}>
            <span aria-hidden="true">‹</span> {back.label}
          </a>
        </nav>
      )}
      <h1>{title}</h1>
      {children}
    </header>
  )
}
