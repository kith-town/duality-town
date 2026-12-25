/** What opens over the sheet (windows.css): its name, the way out of it, and what it holds. */
import { Dialog } from 'kithtown/ui/react/dialog'
import { type ReactNode, useEffect, useRef } from 'react'

/** The dice tray's first line, as a window's is: the tray is no dialog, and stops nothing. */
export function WindowHead({
  title,
  about,
  back,
  close,
  closes = 'Close'
}: {
  title: string
  /** Under the name: what it is for. */
  about?: string | undefined
  /** The way back to the step before. */
  back?: { label: string; press: () => void } | undefined
  close: () => void
  /** What the close button is called. */
  closes?: string
}) {
  return (
    <header className="win-head">
      {back && (
        <button type="button" className="win-back" aria-label={back.label} onClick={back.press}>
          ‹
        </button>
      )}
      <div>
        <h2>{title}</h2>
        {about && <p className="says">{about}</p>}
      </div>
      <button
        type="button"
        className="win-close"
        data-calls-off
        aria-label={closes}
        onClick={close}
      >
        ×
      </button>
    </header>
  )
}

/** A press beside the window (its `<dialog>` itself, not what it holds) stops here, short of the
    kit's own close: what was picked in it would go. */
const staysOpen = (event: Event) => {
  if (event.composedPath()[0] instanceof HTMLDialogElement) event.stopPropagation()
}

/** A dialog over the sheet, the kit's: the page behind it waits. */
export function Window({
  title,
  back,
  close,
  className = '',
  foot,
  children
}: {
  title: string
  back?: { label: string; press: () => void } | undefined
  close: () => void
  className?: string
  /** What the window is for, at the right of its foot: the main action last. */
  foot?: ReactNode
  children: ReactNode
}) {
  const host = useRef<HTMLElement>(null)
  useEffect(() => {
    const at = host.current
    at?.addEventListener('click', staysOpen, true)
    return () => at?.removeEventListener('click', staysOpen, true)
  }, [])
  return (
    <Dialog
      ref={host}
      open
      className={`win ${className}`.trim()}
      heading={title}
      back={back?.label}
      onStBack={back?.press}
      onStClose={close}
    >
      <div className="win-body">{children}</div>
      {foot && (
        <div slot="actions" className="win-foot">
          {foot}
        </div>
      )}
    </Dialog>
  )
}
