/**
 * The sheet's symbols. Each resource has its own shape, drawn here and nowhere
 * else, so a mark reads the same in the builder, on the sheet and in a legend:
 * Hope is a diamond, a Hit Point a rounded square, Stress a slanted box, an
 * Armor Slot a small shield, Proficiency a dot, gold a coin. Gold fill is
 * something you hold (Hope, coins); plum fill is a mark against you. Fear, the
 * GM's, is Hope's diamond in lavender.
 */

import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { mdInline, md as mdToHtml } from '../lib/md'
import { useRoving } from '../lib/useRoving'
import type { Stat } from './stats'

export type MarkKind =
  'hope' | 'fear' | 'hp' | 'stress' | 'armor' | 'dot' | 'coin' | 'handful' | 'bag' | 'chest'

const SHAPES: Record<MarkKind, ReactNode> = {
  hope: <path d="M10 1.8 18.2 10 10 18.2 1.8 10Z" />,
  fear: <path d="M10 1.8 18.2 10 10 18.2 1.8 10Z" />,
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

/** The parts of a derived number, one line each, for the note its word opens. */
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
 * clear it. The keyboard has it as one stop, the arrow keys between its slots. Without `onChange` it is a read-only picture of the same thing.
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
  const row = useRoving<HTMLSpanElement>()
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
    <span className="track" role="toolbar" aria-label={`${label}: ${value} of ${max}`} ref={row}>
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

/** The names of the spells a grimoire holds; none for any other card. */
export const spellsOf = (text: string): string[] =>
  [...text.matchAll(/^\*\*\*([^*]+?):?\*\*\*/gm)].flatMap(m => (m[1] ? [m[1]] : []))

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** A damage type as a weapon badge writes it: phy, mag. */
export const typeShort = (t: string): string =>
  t === 'physical' ? 'phy' : t === 'magic' ? 'mag' : t
