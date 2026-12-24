/**
 * The name of a campaign or an encounter, over its page. It is a heading like any other, with a
 * pencil after it: that turns it into labelled fields until the reader leaves them.
 */
import type { ReactNode } from 'react'
import { useEdit } from './useEdit'

const Pencil = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path
      d="M10.9 2.6 13.4 5.1 5.4 13.1 2.3 13.7 2.9 10.6ZM9.4 4.1 11.9 6.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
)

export function Named({
  name,
  edit,
  line,
  onDone,
  children
}: {
  name: string
  /** What the pencil says: "Edit name and pitch". */
  edit: string
  /** Under the name. */
  line?: ReactNode
  /** They are done typing. */
  onDone?: () => void
  /** The fields. */
  children: ReactNode
}) {
  const { editing, open, box, opener } = useEdit<HTMLDivElement>(onDone ? { onDone } : {})
  return (
    <div className="named" ref={box}>
      {editing ? (
        <>
          <h1 className="sr-only">{name}</h1>
          <div className="fields">{children}</div>
        </>
      ) : (
        <>
          <div className="named-line">
            <h1>{name}</h1>
            <button
              ref={opener}
              type="button"
              className="pencil"
              aria-label={edit}
              title={edit}
              onClick={open}
            >
              <Pencil />
            </button>
          </div>
          {line}
        </>
      )}
    </div>
  )
}
