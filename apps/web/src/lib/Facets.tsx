/** Chips in a row that narrow a list or set one thing: a single Tab stop, the arrow keys between them. */
import type { ReactNode } from 'react'
import { useRoving } from './useRoving'

export function Facets({
  label,
  className = '',
  children
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  const row = useRoving<HTMLDivElement>()
  return (
    <div className={`facets ${className}`.trim()} role="toolbar" aria-label={label} ref={row}>
      {children}
    </div>
  )
}
