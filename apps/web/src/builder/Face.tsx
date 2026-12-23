/** A character's face in a list: their own artwork, or their class's two domains, half and half. */
import { type CSSProperties, useState } from 'react'
import type { Character } from './character'
import { find } from './data'
import { DomainIcon } from './marks'
import { portraitSrc } from './portrait'

export function Face({ c }: { c: Character }) {
  /** The address that failed to load (a file gone from storage): the domains stand in for it. */
  const [failed, setFailed] = useState<string | null>(null)
  const src = portraitSrc(c)
  if (src && src !== failed)
    return <img className="likeness" src={src} alt="" onError={() => setFailed(src)} />
  return (
    <span className="likeness" aria-hidden="true">
      {find.class(c.class)?.domains.map(x => (
        <span key={x} style={{ '--t': `var(--domain-${x})` } as CSSProperties}>
          <DomainIcon domain={x} />
        </span>
      ))}
    </span>
  )
}
