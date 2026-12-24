/** A card's small button: what a feature does, in a word or two. */

import { pressable } from 'kithtown/ui/focus'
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
        title={title}
        aria-label={label}
        {...pressable(!!disabled, onClick)}
      >
        {children}
      </button>
    </Button>
  )
}
