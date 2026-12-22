/** What opens and closes a card. A reader's sheet is locked, but its cards still open. */
import { Button } from 'kithtown/ui/react/button'
import { createContext, type ReactNode, useContext } from 'react'

/** Whether this is someone else's sheet: its fieldsets are disabled, and so is every button in them. */
export const Reading = createContext(false)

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
  if (useContext(Reading))
    return (
      // biome-ignore lint/a11y/useSemanticElements: a real button is disabled with its fieldset
      <span
        role="button"
        tabIndex={0}
        className={className}
        aria-expanded={!shut}
        aria-label={label}
        onClick={onClick}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          onClick()
        }}
      >
        {children}
      </span>
    )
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
