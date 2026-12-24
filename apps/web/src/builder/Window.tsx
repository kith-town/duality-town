/** What opens over the sheet (windows.css): its name, the way out of it, and what it holds. */
import { type ReactNode, useEffect, useId, useRef } from 'react'

/** A window's first line. The dice tray has one too: it is no dialog, and stops nothing. */
export function WindowHead({
  id,
  title,
  about,
  back,
  close,
  closes = 'Close'
}: {
  id?: string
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
      <div>
        {back && (
          <button type="button" className="win-back" onClick={back.press}>
            ‹ {back.label}
          </button>
        )}
        <h2 id={id}>{title}</h2>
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

/** A dialog over the sheet: the page behind it waits. */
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
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog className={`win ${className}`.trim()} ref={dialog} onClose={close} aria-labelledby={id}>
      <WindowHead id={id} title={title} back={back} close={close} />
      <div className="win-body">{children}</div>
      {foot && <footer className="win-foot">{foot}</footer>}
    </dialog>
  )
}
