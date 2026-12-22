/**
 * The sheet's symbols. Each resource has its own shape, drawn here and nowhere
 * else, so a mark reads the same in the builder, on the sheet and in a legend:
 * Hope is a diamond, a Hit Point a rounded square, Stress a slanted box, an
 * Armor Slot a small shield, Proficiency a dot, gold a coin. Gold fill is
 * something you hold (Hope, coins); plum fill is a mark against you.
 */

import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { mdInline, md as mdToHtml } from '../lib/md'
import { FoldButton } from './Fold'
import type { Stat } from './stats'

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
  )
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
  children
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
        {lines.map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two bonuses can read the same
          <span key={i}>{l}</span>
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
  onChange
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
        {slots.map(i => (
          <Mark key={i} kind={kind} on={i < value} />
        ))}
      </span>
    )
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a stat cell
    <span className="track" role="group" aria-label={`${label}: ${value} of ${max}`}>
      {slots.map(i => (
        <Button native key={i}>
          <button
            type="button"
            className="slot"
            aria-pressed={i < value}
            aria-label={`${label} ${i + 1}`}
            onClick={() => onChange(i + 1 === value ? i : i + 1)}
          >
            <Mark kind={kind} on={i < value} />
          </button>
        </Button>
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
  children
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
          '--domain': `var(--domain-${domain})`
        } as React.CSSProperties
      }
    />
  )
}

/** SRD Markdown, or a GM's own words in it: `md` lets no HTML of theirs through. */
export function Md({ text, inline }: { text: string; inline?: boolean }) {
  const html = inline ? mdInline(text) : mdToHtml(text)
  const Tag = inline ? 'span' : 'div'
  return <Tag className="md" dangerouslySetInnerHTML={{ __html: html }} />
}

/** Marks for the kinds of card that have no domain icon. Our own drawings. */
const GLYPHS = {
  weapon: (
    <>
      <path d="M17.5 2.500h-3.200L6.8 10l3.2 3.2 7.5-7.500Z" />
      <path d="M4.5 9.500l6 6M6.5 13.500l-3.5 3.5" fill="none" />
    </>
  ),
  armor: <path d="M3 2.800h14v7.400c0 4.2-3.2 6.9-7 8-3.8-1.1-7-3.8-7-8Z" />,
  ancestry: (
    <>
      <circle cx="10" cy="6" r="3.4" />
      <path d="M3.5 17.500c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6Z" />
    </>
  ),
  community: <path d="M2.5 10 10 3.2 17.5 10v7.300h-5v-4.600h-5v4.600h-5Z" />,
  experience: <path d="M5 2.500h10v15.200l-5-3.900-5 3.900Z" />,
  hope: <path d="M10 1.800 18.200 10 10 18.200 1.800 10Z" />,
  transformation: <path d="M12.5 2.200a8 8 0 1 0 5.300 13.600A6.400 6.400 0 0 1 12.500 2.200Z" />
} as const

/**
 * The one card frame. Everything a character holds is drawn with it: domain
 * cards, weapons, armor, the class, each subclass stage, ancestry, community,
 * transformation.
 * The header is the colour band and carries the whole identity of the card:
 * a banner number (level or tier), icons, the name, the kind of thing, a badge.
 * Below it the rules text, then one footer line: source, fine print, actions.
 */
export function PlayCard({
  color,
  color2,
  banner,
  icons,
  glyph,
  name,
  href: link,
  type,
  lines,
  badge,
  badgeTitle,
  page,
  on,
  shut,
  fold,
  action,
  note,
  foot,
  className,
  children
}: {
  /** A CSS colour: a domain's, or the kind's own. */
  color: string
  /** A second colour for a class, whose band runs from one domain to the other. */
  color2?: string
  banner?: { label: string; value: number | string }
  /** Domain slugs whose icons sit in the header. */
  icons?: string[]
  /** Our own mark for a kind that has no domain: it tells kinds apart without colour. */
  glyph?: keyof typeof GLYPHS
  name: ReactNode
  href?: string
  type?: ReactNode
  /** A header on two lines, for what is attacked with: name and what it is, then how it hits. */
  lines?: { what?: ReactNode; how: ReactNode }
  badge?: ReactNode
  badgeTitle?: string
  page?: number
  /** Domain cards carry the licence's fine print. */
  on?: boolean
  shut?: boolean
  /** A card that switches between Shortform (the header alone) and Full. */
  fold?: () => void
  /** A button in the header, for a card that is its header alone. */
  action?: ReactNode
  /** What the page says about this card: kept inside the card, under its rules text. */
  note?: ReactNode
  foot?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <article
      className={`pcard${on ? ' on' : ''}${shut ? ' shut' : ''}${lines ? ' two-line' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--c': color, '--c2': color2 ?? color } as React.CSSProperties}
    >
      <header className="pcard-head">
        {banner && (
          <span className="pcard-banner" title={banner.label}>
            <small>{banner.label}</small>
            {banner.value}
          </span>
        )}
        {icons?.map(x => (
          <span
            key={x}
            className="domain-icon pcard-icon"
            title={cap(x)}
            style={{ '--icon': `url(/domains/${x}.png)` } as React.CSSProperties}
          />
        ))}
        {glyph && (
          <svg className="pcard-glyph" viewBox="0 0 20 20" aria-hidden="true">
            {GLYPHS[glyph]}
          </svg>
        )}
        <div className="pcard-title">
          <h3>{link ? <a href={link}>{name}</a> : name}</h3>
          {lines?.what && <span className="pcard-what">{lines.what}</span>}
          {type && <p className="pcard-type">{type}</p>}
        </div>
        {lines && <span className="pcard-how">{lines.how}</span>}
        {badge && (
          <span className="pcard-badge" title={badgeTitle}>
            {badge}
          </span>
        )}
        {action}
        {fold && (
          <FoldButton
            className="pcard-fold"
            shut={!!shut}
            label={shut ? 'Show the full card' : 'Show the short card'}
            onClick={fold}
          >
            {shut ? '▸' : '▾'}
          </FoldButton>
        )}
      </header>
      {!shut && (
        <div className="pcard-body">
          {children}
          {note && <div className="pcard-note">{note}</div>}
          {!foot && <Src page={page} href={link} />}
        </div>
      )}
      {!shut && foot && (
        <footer className="pcard-foot">
          <Src page={page} href={link} />
          {foot}
        </footer>
      )}
    </article>
  )
}

/** The SRD page a thing comes from, which opens its own page here. */
export function Src({ page, href: to }: { page?: number | undefined; href?: string | undefined }) {
  if (!page) return <span className="src" />
  return (
    <span className="src pcard-src">{to ? <a href={to}>SRD p.{page}</a> : `SRD p.${page}`}</span>
  )
}

/** The names of the spells a grimoire holds; none for any other card. */
export const spellsOf = (text: string): string[] =>
  [...text.matchAll(/^\*\*\*([^*]+?):?\*\*\*/gm)].flatMap(m => (m[1] ? [m[1]] : []))

/** A domain card held by a character. */
export function HandCard({
  card,
  on,
  shut,
  fold,
  action,
  note,
  children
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
  /** Shortform: the header alone, as cards in the vault are until opened. */
  shut?: boolean
  fold?: () => void
  /** What the card rolls, in the header of a short one. */
  action?: ReactNode
  note?: ReactNode
  children?: ReactNode
}) {
  /** A grimoire's spells, by name: short, it still says what it holds. */
  const spells = spellsOf(card.text)
  return (
    <PlayCard
      color={`var(--domain-${card.domain})`}
      banner={{ label: 'Lvl', value: card.level }}
      icons={[card.domain]}
      name={card.name}
      href={`/domain-cards/${card.slug}/`}
      type={shut && spells.length ? spells.join(', ') : `${cap(card.domain)} ${card.type}`}
      badge={
        <>
          {card.recallCost}
          <svg className="bolt" viewBox="0 0 10 14" aria-hidden="true">
            <path d="M6 0 0 8h4l-1 6 7-8.5H6L7 0z" fill="currentColor" />
          </svg>
        </>
      }
      badgeTitle="Recall Cost"
      page={card.source.page}
      on={on}
      shut={shut}
      fold={fold}
      action={shut ? action : undefined}
      note={note}
      foot={children}
    >
      <Md text={card.text} />
    </PlayCard>
  )
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** A damage type as a weapon badge writes it: phy, mag. */
export const typeShort = (t: string): string =>
  t === 'physical' ? 'phy' : t === 'magic' ? 'mag' : t
