/**
 * The sheet's symbols. Each resource has its own shape, drawn here and nowhere
 * else, so a mark reads the same in the builder, on the sheet and in a legend:
 * Hope is a diamond, a Hit Point a rounded square, Stress a slanted box, an
 * Armor Slot a small shield, Proficiency a dot, gold a coin. Gold fill is
 * something you hold (Hope, coins); plum fill is a mark against you.
 */
import type { ReactNode } from 'react'
import { mdInline, md as mdToHtml } from '../lib/md'
import type { Stat } from './character'

export type MarkKind =
  | 'hope'
  | 'hp'
  | 'stress'
  | 'armor'
  | 'dot'
  | 'coin'
  | 'handful'
  | 'bag'
  | 'chest'

const SHAPES: Record<MarkKind, ReactNode> = {
  hope: <path d="M10 1.8 18.2 10 10 18.2 1.8 10Z" />,
  hp: <rect x="2.5" y="2.5" width="15" height="15" rx="3.5" />,
  stress: <path d="M6.6 3h11.2l-4.4 14H2.2Z" />,
  armor: <path d="M3 2.8h14v7.4c0 4.2-3.2 6.9-7 8-3.8-1.1-7-3.8-7-8Z" />,
  dot: <circle cx="10" cy="10" r="6" />,
  coin: <circle cx="10" cy="10" r="7.2" />,
  // Gold, as the SRD counts it: a handful of loose coins, a tied bag, a chest.
  handful: (
    <>
      <circle cx="6.3" cy="13" r="4.3" />
      <circle cx="13.7" cy="13" r="4.3" />
      <circle cx="10" cy="6.8" r="4.3" />
    </>
  ),
  bag: (
    <>
      <path d="M7.2 6.4C4.6 8 3 10.6 3 13.2c0 3 2.7 4.8 7 4.8s7-1.8 7-4.8c0-2.6-1.6-5.2-4.2-6.800Z" />
      <path d="M6.6 2.200h6.800l-1.6 4.200H8.200Z" />
    </>
  ),
  chest: (
    <>
      <path d="M2.5 9.500a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5V17h-15Z" />
      <path d="M2.5 10.500h15M10 9v3.2" fill="none" />
    </>
  ),
}

/**
 * A number that shows its working. Hover or focus it and the parts of the sum
 * appear, one to a line, with the total last.
 */
export function Calc({
  lines,
  total,
  end,
  className,
  children,
}: {
  lines: string[]
  total?: string | number
  /** Anchor the working to the right edge, for numbers near the page's right side. */
  end?: boolean
  className?: string
  children: ReactNode
}) {
  if (!lines.length) return <span className={className}>{children}</span>
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: focus is how a keyboard or a tap opens the working
    <span className={`calc${end ? ' end' : ''}${className ? ` ${className}` : ''}`} tabIndex={0}>
      {children}
      <span className="calc-tip" role="tooltip">
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
        {total !== undefined && <b>= {total}</b>}
      </span>
    </span>
  )
}

/** The parts of a derived number as lines for `Calc`. */
export const working = (s: Stat | null | undefined): string[] =>
  s ? s.parts.map((p, i) => `${i === 0 ? p.value : signedNum(p.value)} ${p.label}`) : []
const signedNum = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

export function Mark({ kind, on }: { kind: MarkKind; on: boolean }) {
  return (
    <svg className={`mark mark-${kind}${on ? ' on' : ''}`} viewBox="0 0 20 20" aria-hidden="true">
      {SHAPES[kind]}
    </svg>
  )
}

/**
 * A row of slots. Click a slot to mark up to it; click the last marked slot to
 * clear it. Without `onChange` it is a read-only picture of the same thing.
 */
export function Track({
  kind,
  label,
  value,
  max,
  onChange,
}: {
  kind: MarkKind
  label: string
  value: number
  max: number
  onChange?: (value: number) => void
}) {
  const slots = Array.from({ length: max }, (_, i) => i)
  if (!onChange)
    return (
      <span className="track" role="img" aria-label={`${label}: ${value} of ${max}`}>
        {slots.map((i) => (
          <Mark key={i} kind={kind} on={i < value} />
        ))}
      </span>
    )
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a stat cell
    <span className="track" role="group" aria-label={`${label}: ${value} of ${max}`}>
      {slots.map((i) => (
        <button
          key={i}
          type="button"
          className="slot"
          aria-pressed={i < value}
          aria-label={`${label} ${i + 1}`}
          onClick={() => onChange(i + 1 === value ? i : i + 1)}
        >
          <Mark kind={kind} on={i < value} />
        </button>
      ))}
    </span>
  )
}

/** A number in a shield, with the sum it came from as its tooltip. */
export function Shield({
  label,
  stat,
  signed: withSign,
  className,
  end,
  children,
}: {
  label: ReactNode
  stat: Stat | null
  signed?: boolean
  className?: string
  end?: boolean
  children?: ReactNode
}) {
  const n = stat?.value ?? 0
  const shown = !stat ? '–' : withSign ? signedNum(n) : n
  return (
    <div className={`shield${className ? ` ${className}` : ''}`}>
      <span className="shield-label">{label}</span>
      <Calc className="shield-num" lines={working(stat)} total={shown} end={end}>
        {shown}
      </Calc>
      {children}
    </div>
  )
}

export function DomainIcon({ domain }: { domain: string }) {
  return (
    <span
      className="domain-icon"
      title={domain.charAt(0).toUpperCase() + domain.slice(1)}
      style={
        {
          '--icon': `url(/domains/${domain}.png)`,
          '--domain': `var(--domain-${domain})`,
        } as React.CSSProperties
      }
    />
  )
}

/** SRD Markdown. The text is the repo's own data, never user input. */
export function Md({ text, inline }: { text: string; inline?: boolean }) {
  const html = inline ? mdInline(text) : mdToHtml(text)
  const Tag = inline ? 'span' : 'div'
  return <Tag className="md" dangerouslySetInnerHTML={{ __html: html }} />
}

/**
 * A domain card in the hand: the reference site's `.dcard` (level banner, recall
 * badge, domain border, title, type) without the art panel or the fixed 5:7 shape.
 */
export function HandCard({
  card,
  on,
  shut,
  children,
}: {
  card: {
    slug: string
    name: string
    domain: string
    level: number
    type: string
    recallCost: number
    text: string
    source: { page: number }
  }
  on?: boolean
  /** Folded to its title strip, as cards in the vault are until opened. */
  shut?: boolean
  children?: ReactNode
}) {
  return (
    <article
      className={`dcard held${on ? ' on' : ''}${shut ? ' shut' : ''}`}
      style={{ '--domain': `var(--domain-${card.domain})` } as React.CSSProperties}
    >
      <div className="dcard-art" aria-hidden="true">
        <span
          className="dcard-glyph domain-icon"
          style={{ '--icon': `url(/domains/${card.domain}.png)` } as React.CSSProperties}
        />
      </div>
      <span className="dcard-level" title="Level">
        <small>Lvl</small>
        {card.level}
      </span>
      <span className="dcard-recall" title="Recall Cost">
        {card.recallCost}
        <span className="bolt" aria-hidden="true">
          ⚡
        </span>
      </span>
      <div className="dcard-title">
        <h3>
          <a href={`/domain-cards/${card.slug}/`}>{card.name}</a>
        </h3>
        <p className="dcard-type">
          {cap(card.domain)} {card.type}
        </p>
      </div>
      {!shut && (
        <div className="dcard-text">
          <Md text={card.text} />
        </div>
      )}
      <footer className="dcard-foot">
        <span className="src">SRD p.{card.source.page}</span>
        {children}
      </footer>
      <p className="compat-mark">Daggerheart™ Compatible. Terms at Daggerheart.com.</p>
    </article>
  )
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
