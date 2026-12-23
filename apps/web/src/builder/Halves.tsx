/**
 * A page of the Builder in the site's two halves (styles/halves.css): what it is of, and what you
 * set on it, on the dark one; what you read or do on the light one. A page with no script of its
 * own has them from Base.astro and Side.astro.
 */
import { type ReactNode, useState } from 'react'
import { working } from './marks'
import { Note } from './Note'
import { type Stat, signed } from './stats'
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

/** How long a waiting line stays unseen, so a fast load never flashes it (styles/global.css). */
const LATE = 400

/** How much of that the line this one takes over from has done already. */
function waited(): number {
  const line = document.querySelector('main [data-waiting-page]')
  if (!line) return 0
  // A line that already shows has no animation left.
  return Number(line.getAnimations?.()[0]?.currentTime ?? LATE)
}

/** What a page that is not here yet says. It goes on from the line before it, so it never blinks. */
function WaitingLine({ children }: { children: ReactNode }) {
  const [animationDelay] = useState(() => `${Math.max(0, LATE - waited())}ms`)
  return (
    <p className="says" role="status" data-waiting-page="" style={{ animationDelay }}>
      {children}
    </p>
  )
}

/** Before there is anything to show: the halves are there already, so nothing jumps when it comes. */
export function Waiting({ title, children }: { title?: string; children: string }) {
  const says = <WaitingLine>{children}</WaitingLine>
  return <Halves side={title ? <PageName title={title}>{says}</PageName> : says}>{null}</Halves>
}

/** How a dark half opens: the way back, the page's name, and a line or two on what it is. */
export function PageName({
  back,
  title,
  children
}: {
  back?: { href: string; label: string }
  /** Its words, or the box they are written in. */
  title: ReactNode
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

/** A number on a dark half, over its name: on hover, what it is and what it adds up from. */
export function Figure({
  name,
  stat,
  text,
  was,
  plus = false
}: {
  name: string
  stat: Stat | null | undefined
  text?: ReactNode
  /** What it is before the level being gained: one that changes says so. */
  was?: number | undefined
  /** Said with its sign, as a trait is. */
  plus?: boolean
}) {
  const say = (n: number) => (plus ? signed(n) : n)
  const up = was !== undefined && !!stat && stat.value !== was
  return (
    <li className={up ? 'figure up' : 'figure'}>
      <Note
        className="num"
        label={`${name} ${stat ? say(stat.value) : 'not known yet'}`}
        title={name}
        text={text}
        lines={working(stat)}
        total={stat?.value}
      >
        {stat ? say(stat.value) : '–'}
      </Note>
      <span className="figure-name">
        {name}
        {up && <small>was {say(was)}</small>}
      </span>
    </li>
  )
}
