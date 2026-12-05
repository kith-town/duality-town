/**
 * The sheet's symbols. Each resource has its own shape, drawn here and nowhere
 * else, so a mark reads the same in the builder, on the sheet and in a legend:
 * Hope is a diamond, a Hit Point a rounded square, Stress a slanted box, an
 * Armor Slot a small shield, Proficiency a dot, gold a coin. Gold fill is
 * something you hold (Hope, coins); plum fill is a mark against you.
 */
import type { ReactNode } from 'react'
import { mdInline, md as mdToHtml } from '../lib/md'
import { explain, type Stat } from './character'

export type MarkKind = 'hope' | 'hp' | 'stress' | 'armor' | 'dot' | 'coin'

const SHAPES: Record<MarkKind, ReactNode> = {
  hope: <path d="M10 1.8 18.2 10 10 18.2 1.8 10Z" />,
  hp: <rect x="2.5" y="2.5" width="15" height="15" rx="3.5" />,
  stress: <path d="M6.6 3h11.2l-4.4 14H2.2Z" />,
  armor: <path d="M3 2.8h14v7.4c0 4.2-3.2 6.9-7 8-3.8-1.1-7-3.8-7-8Z" />,
  dot: <circle cx="10" cy="10" r="6" />,
  coin: <circle cx="10" cy="10" r="7.2" />,
}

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
  children,
}: {
  label: ReactNode
  stat: Stat | null
  signed?: boolean
  className?: string
  children?: ReactNode
}) {
  const n = stat?.value ?? 0
  return (
    <div
      className={`shield${className ? ` ${className}` : ''}`}
      title={stat ? explain(stat) : undefined}
    >
      <span className="shield-label">{label}</span>
      <span className="shield-num">
        {!stat ? '–' : withSign ? (n < 0 ? `−${-n}` : `+${n}`) : n}
      </span>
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
      className={`dcard hand${on ? ' on' : ''}${shut ? ' shut' : ''}`}
      style={{ '--domain': `var(--domain-${card.domain})` } as React.CSSProperties}
    >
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
          <DomainIcon domain={card.domain} /> {cap(card.domain)} {card.type}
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
    </article>
  )
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
