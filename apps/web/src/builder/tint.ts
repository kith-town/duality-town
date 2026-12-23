import type { CSSProperties } from 'react'

/** A block in the colour of what it belongs to, a domain's (`.blk[data-tint]` in styles/halves.css). */
export const tint = (domain: string | undefined): { 'data-tint'?: ''; style?: CSSProperties } =>
  domain ? { 'data-tint': '', style: { '--t': `var(--domain-${domain})` } as CSSProperties } : {}
