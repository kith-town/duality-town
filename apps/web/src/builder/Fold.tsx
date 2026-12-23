/** What opens and closes a card. */
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'

export function FoldButton({
  className,
  shut,
  label,
  onClick,
  children
}: {
  className: string
  shut: boolean
  label?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button native>
      <button
        type="button"
        className={className}
        aria-expanded={!shut}
        aria-label={label}
        onClick={onClick}
      >
        {children}
      </button>
    </Button>
  )
}
