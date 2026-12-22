/** A card's small button: what a feature does, in a word or two. */
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'

export function Mini({
  onClick,
  disabled,
  title,
  label,
  children
}: {
  onClick: () => void
  disabled?: boolean
  title?: string
  label?: string
  children: ReactNode
}) {
  return (
    <Button native size="sm">
      <button
        type="button"
        className="mini"
        disabled={disabled}
        title={title}
        aria-label={label}
        onClick={onClick}
      >
        {children}
      </button>
    </Button>
  )
}
