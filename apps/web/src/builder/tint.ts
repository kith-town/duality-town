import type { CSSProperties } from 'react'

/** A block in the colour of what it belongs to, a domain's (`.blk[data-tint]` in styles/halves.css). */
export const tint = (domain: string | undefined): { 'data-tint'?: ''; style?: CSSProperties } =>
  tintOf(domain ? `var(--domain-${domain})` : undefined)

/** The same from the colour itself. A domain's has a ground set by hand (`--tint-*`, global.css); any other is mixed. */
export const tintOf = (color: string | undefined): { 'data-tint'?: ''; style?: CSSProperties } => {
  if (!color) return {}
  const style: Record<`--${string}`, string> = { '--t': color }
  if (color.startsWith('var(--domain-')) style['--wash'] = color.replace('--domain-', '--tint-')
  return { 'data-tint': '', style: style as CSSProperties }
}
