/**
 * A page of the Builder in the site's two halves (styles/halves.css): what it is of, and what you
 * set on it, on the dark one; what you read or do on the light one. A page with no script of its
 * own has them from Base.astro and Side.astro.
 */
import { type CSSProperties, type ReactNode, useState } from 'react'
import { type Coming, delayLeft, LightGhosts, SideGhost } from './Ghosts'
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

/**
 * Before there is anything to show: the halves are there already, with ghost boxes where the words
 * will be, so nothing jumps when they come. What it waits for is said to a screen reader.
 */
export function Waiting({
  title,
  of,
  why,
  children
}: {
  /** The page's name, when it is known. */
  title?: string
  of: Coming
  /** Why it takes so long, once that is known: said in words, in place of the ghosts. */
  why?: string | undefined
  children: string
}) {
  const [delay] = useState(delayLeft)
  const style = { '--st-ghost-delay': delay } as CSSProperties
  const says = why ? (
    <p className="says" role="status" data-waiting-page="">
      {why}
    </p>
  ) : (
    <div data-waiting-page="" style={style}>
      <SideGhost named={!!title} label={children} />
    </div>
  )
  return (
    <Halves
      className={of === 'characters' ? 'roster' : ''}
      side={title ? <PageName title={title}>{says}</PageName> : says}
    >
      {!why && <LightGhosts of={of} style={style} />}
    </Halves>
  )
}

/** How a dark half opens: the way back, the page's name, and a line or two on what it is. */
export function PageName({
  back,
  title,
  heading = <h1>{title}</h1>,
  children
}: {
  back?: { href: string; label: string }
  title?: ReactNode
  /** In place of the plain heading: one that can be edited (`campaigns/Named.tsx`). */
  heading?: ReactNode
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
      {heading}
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
